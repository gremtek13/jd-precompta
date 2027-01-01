import { describe, expect, it } from 'vitest'
import {
  acquisitionsDesBiens, amortissementCumuleCentimes, bienRepris, compteAmortissement, dotationAEcrire, dotationConforme, dotationDeLExercice, montantDeFactureDifferent,
  dotationsDuRegistre, dotationsEnDefaut, dotationSurPeriode, ecritureDeLaDotation, FORMAT_COMPTE_IMMOBILISATION, miseEnService,
  planAmortissement, rang360, refusBien, REFUS_DOTATION_SANS_NATURE, refusDotation, refusNature, valeurSaisie,
  bienReprisSansPiece, refusBienRepris, dateDuCumulRepris, refusDuCumulRepris,
} from './amortissements'
import { COMPTE_DOTATIONS_AMORTISSEMENTS, libelleCompteTenu } from './comptes'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import type { EcritureBrouillon, Immobilisation, NatureImmobilisation } from './types'
import { derniereDefinitionSql, fichiersDuSchema, fichiersPrepares } from '../test/schema'
import { NON_VALIDEE } from '../test/ecritures'

// TYPÉ sans `as` : le compilateur confronte chaque champ à la table.
const bien = (o: Partial<Immobilisation> = {}): Immobilisation => ({
  id: 'i1', dossier_id: 'd1', piece_id: 'p1', nature_id: 'n-info', libelle: 'Ordinateur portable',
  valeur: 1200, date_acquisition: '2025-07-01', date_mise_en_service: null, duree_annees: 3,
  created_at: '2025-07-02T10:00:00Z', ...o,
})

const INFORMATIQUE: NatureImmobilisation = {
  id: 'n-info', dossier_id: null, libelle: 'Informatique (ordinateur, imprimante...)', duree_annees_defaut: 3,
  ordre: 2, compte_immobilisation: '218300',
}

const ecriture = (o: Partial<EcritureBrouillon> = {}): EcritureBrouillon => ({
  id: 'e', dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, immobilisation_id: 'i1', vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, date: '2025-12-31',
  compte: COMPTE_DOTATIONS_AMORTISSEMENTS, libelle: 'Dotation 2025 — Ordinateur portable', montant: 200, sens: 'debit',
  statut: 'proposee', created_at: '2026-01-05T10:00:00Z', encaissement_id: null, facture_id: null, ...o,
})

// La dotation écrite d'un exercice, telle que la base la garde : le 681100 au débit, le 28 au crédit.
const dotationEcrite = (annee: number, montant: number, o: Partial<EcritureBrouillon> = {}): EcritureBrouillon[] => [
  ecriture({ id: `e-${annee}-d`, date: `${annee}-12-31`, montant, sens: 'debit', ...o }),
  ecriture({ id: `e-${annee}-c`, date: `${annee}-12-31`, montant, sens: 'credit', compte: '281830', ...o }),
]

describe('rang360 — le jour en mois de trente jours, comme `rang_360` en base', () => {
  it('compte un 31 comme un 30, et saute le 29 et le 30 février', () => {
    expect(rang360('2025-01-01')).toBe(2025 * 360)
    expect(rang360('2025-01-30')).toBe(2025 * 360 + 29)
    expect(rang360('2025-01-31')).toBe(2025 * 360 + 29)
    expect(rang360('2025-02-28')).toBe(2025 * 360 + 57)
    expect(rang360('2024-02-29')).toBe(2024 * 360 + 58)
    expect(rang360('2025-03-01')).toBe(2025 * 360 + 60)
    expect(rang360('2025-12-31')).toBe(2025 * 360 + 359)
    expect(rang360('2026-01-01') - rang360('2025-12-31')).toBe(1)
  })
})

// LA TABLE DE PARITÉ, RELEVÉE EN BASE le 01/10/2026 par `dotation_amortissement(valeur, durée, mise en
// service, exercice)` : quinze biens choisis pour leurs bornes — un 29 février, un 31, un 1er janvier, un
// 31 décembre, un bien d'un centime de trop pour une division juste, un bien à 999 999,99 €, une durée de
// cinquante ans. La base REFUSE une écriture qui ne vaut pas sa dotation au centime : un écart ici, c'est
// une écriture juste refusée en production. (Les essais de la base en rejouent sept, voir
// supabase/essais/dotations.sql, contrôle 29.)
const TABLE_BASE: [number, number, string, [number, number][]][] = [
  [1233, 3, '2023-11-30', [[2022, 0], [2023, 35.39], [2024, 411], [2025, 411], [2026, 375.61]]],
  [1000, 4, '2024-02-29', [[2023, 0], [2024, 209.72], [2025, 250], [2026, 250], [2027, 250], [2028, 40.28]]],
  [679.84, 2, '2024-12-20', [[2023, 0], [2024, 10.39], [2025, 339.92], [2026, 329.53]]],
  [600, 1, '2025-01-01', [[2024, 0], [2025, 600]]],
  [5000, 5, '2025-01-01', [[2024, 0], [2025, 1000], [2026, 1000], [2027, 1000], [2028, 1000], [2029, 1000]]],
  [1000, 3, '2025-01-31', [[2024, 0], [2025, 306.48], [2026, 333.33], [2027, 333.34], [2028, 26.85]]],
  [1000, 1, '2025-02-28', [[2024, 0], [2025, 841.67], [2026, 158.33]]],
  [1234.56, 7, '2025-03-15', [[2024, 0], [2025, 140.11], [2026, 176.37], [2027, 176.36], [2028, 176.37], [2029, 176.37], [2030, 176.36], [2031, 176.37], [2032, 36.25]]],
  [333.33, 3, '2025-04-30', [[2024, 0], [2025, 74.38], [2026, 111.11], [2027, 111.11], [2028, 36.73]]],
  [999999.99, 10, '2025-05-17', [[2024, 0], [2025, 62222.22], [2026, 100000], [2027, 100000], [2028, 100000], [2029, 100000], [2030, 100000], [2031, 100000], [2032, 99999.99], [2033, 100000], [2034, 100000], [2035, 37777.78]]],
  [100000, 50, '2025-06-15', [[2024, 0], [2025, 1088.89], [2026, 2000], [2027, 2000], [2028, 2000], [2029, 2000], [2030, 2000], [2031, 2000], [2032, 2000], [2033, 2000], [2034, 2000], [2035, 2000], [2036, 2000]]],
  [1.01, 1, '2025-07-01', [[2024, 0], [2025, 0.51], [2026, 0.5]]],
  [2500, 3, '2025-08-31', [[2024, 0], [2025, 280.09], [2026, 833.34], [2027, 833.33], [2028, 553.24]]],
  [750, 2, '2025-12-31', [[2024, 0], [2025, 1.04], [2026, 375], [2027, 373.96]]],
  [12000, 5, '2026-07-01', [[2025, 0], [2026, 1200], [2027, 2400], [2028, 2400], [2029, 2400], [2030, 2400], [2031, 1200], [2032, 0]]],
]

describe('dotationDeLExercice — le calcul de la base, au centime', () => {
  it.each(TABLE_BASE)('%s € sur %s ans mis en service le %s', (valeur, duree, mise, attendues) => {
    const b = bien({ valeur, duree_annees: duree, date_acquisition: mise })
    for (const [annee, montant] of attendues) expect([annee, dotationDeLExercice(b, annee)]).toEqual([annee, montant])
  })

  it('fait la valeur EXACTE en somme, sans annuité de rattrapage', () => {
    for (const [valeur, duree, mise] of TABLE_BASE) {
      const plan = planAmortissement(bien({ valeur, duree_annees: duree, date_acquisition: mise }))
      expect(plan.reduce((s, a) => s + Math.round(a.dotation * 100), 0)).toBe(Math.round(valeur * 100))
      expect(plan[plan.length - 1].valeurNette).toBe(0)
    }
  })

  it('part de la mise en service quand elle est saisie, pas de l’acquisition', () => {
    const acquis = bien({ date_acquisition: '2025-03-10', date_mise_en_service: '2025-07-01' })
    expect(miseEnService(acquis)).toBe('2025-07-01')
    expect(dotationDeLExercice(acquis, 2025)).toBe(200)
    expect(miseEnService(bien({ date_acquisition: '2025-03-10' }))).toBe('2025-03-10')
    // Du 10 mars : 291 jours en service sur les 1 080 de la durée.
    expect(dotationDeLExercice(bien({ date_acquisition: '2025-03-10' }), 2025)).toBe(323.33)
  })

  it('ne dépend pas du fuseau : un calcul sur des chaînes, pas sur des `Date`', () => {
    const avant = process.env.TZ
    try {
      for (const tz of ['Pacific/Auckland', 'America/Martinique', 'UTC']) {
        process.env.TZ = tz
        expect(dotationDeLExercice(bien({ date_acquisition: '2025-01-01' }), 2025)).toBe(400)
      }
    } finally {
      process.env.TZ = avant
    }
  })

  it('rend l’amortissement cumulé en centimes entiers, plafonné à la valeur', () => {
    const b = bien()
    expect(amortissementCumuleCentimes(b, rang360('2025-06-30'))).toBe(0n)
    expect(amortissementCumuleCentimes(b, rang360('2025-07-01'))).toBe(111n)
    expect(amortissementCumuleCentimes(b, rang360('2028-12-31'))).toBe(120000n)
    expect(amortissementCumuleCentimes(b, rang360('2040-12-31'))).toBe(120000n)
  })
})

// LE PLAN CONTINUÉ DEPUIS UN CUMUL REPRIS (EXP58-Q5) : la TABLE DE PARITÉ, RELEVÉE SUR UNE COPIE DE LA RÉPLIQUE le 17/11/2026,
// la migration préparée `cumul_repris_des_biens` appliquée, par `dotation_amortissement_continue(valeur, durée, mise en
// service, cumul repris, date du cumul, exercice)`. Quatorze biens choisis pour leurs bornes : un cumul en retard sur le
// registre (A, J), en avance (L), nul avant la mise en service ou après (C, D), égal à la valeur (F, G — G au plan fini à la
// reprise), de quelques centimes (H), d'un jour de service (K), à 999 999,99 € (E), un 29 février (C), une reprise datée d'une
// autre année (M), un plan qui finit au premier trimestre (N). Les années avant le cumul : le cumul repris réparti sur les jours
// en service jusqu'à lui (aucune ne s'écrit). La base REFUSE une dotation qui ne vaut pas ce calcul au centime : un écart ici,
// c'est une écriture juste refusée. (L'essai de la base en rejoue une part : supabase/essais/cumulReprisDesBiens.sql.)
const TABLE_CONTINUEE: [string, number, number, string, number, string, [number, number][]][] = [
  ['A', 4800, 5, '2022-03-15', 2000, '2024-12-31', [[2021, 0], [2022, 568.59], [2023, 715.70], [2024, 715.71], [2025, 1269.52], [2026, 1269.52], [2027, 260.96], [2028, 0]]],
  ['B', 1233, 3, '2023-11-30', 500, '2024-12-31', [[2022, 0], [2023, 39.64], [2024, 460.36], [2025, 382.99], [2026, 350.01], [2027, 0]]],
  ['C', 1000, 4, '2024-02-29', 0, '2024-12-31', [[2023, 0], [2024, 0], [2025, 316.34], [2026, 316.35], [2027, 316.34], [2028, 50.97], [2029, 0]]],
  ['D', 12000, 5, '2025-07-01', 0, '2024-12-31', [[2024, 0], [2025, 1200], [2026, 2400], [2027, 2400], [2028, 2400], [2029, 2400], [2030, 1200], [2031, 0]]],
  ['E', 999999.99, 10, '2020-05-17', 432109.87, '2024-12-31', [[2019, 0], [2020, 58168.64], [2021, 93485.30], [2022, 93485.31], [2023, 93485.31], [2024, 93485.31], [2025, 105599.40], [2026, 105599.40], [2027, 105599.41], [2028, 105599.40], [2029, 105599.40], [2030, 39893.11], [2031, 0]]],
  ['F', 750, 2, '2023-12-31', 750, '2024-12-31', [[2022, 0], [2023, 2.08], [2024, 747.92], [2025, 0], [2026, 0]]],
  ['G', 600, 1, '2023-01-01', 600, '2024-12-31', [[2022, 0], [2023, 300], [2024, 300], [2025, 0]]],
  ['H', 1.01, 3, '2024-07-01', 0.17, '2024-12-31', [[2023, 0], [2024, 0.17], [2025, 0.34], [2026, 0.33], [2027, 0.17], [2028, 0]]],
  ['I', 2500, 3, '2022-08-31', 2400, '2024-12-31', [[2021, 0], [2022, 345.30], [2023, 1027.35], [2024, 1027.35], [2025, 100], [2026, 0]]],
  ['J', 3333.33, 7, '2019-10-15', 1234.56, '2024-12-31', [[2018, 0], [2019, 50.01], [2020, 236.91], [2021, 236.91], [2022, 236.91], [2023, 236.91], [2024, 236.91], [2025, 1173.23], [2026, 925.54], [2027, 0]]],
  ['K', 1000, 3, '2024-12-31', 0.28, '2024-12-31', [[2023, 0], [2024, 0.28], [2025, 333.55], [2026, 333.55], [2027, 332.62], [2028, 0]]],
  ['L', 5000, 5, '2021-01-01', 3900, '2024-12-31', [[2020, 0], [2021, 975], [2022, 975], [2023, 975], [2024, 975], [2025, 1100], [2026, 0], [2027, 0]]],
  ['M', 12000, 5, '2023-07-01', 3000, '2023-12-31', [[2022, 0], [2023, 3000], [2024, 2000], [2025, 2000], [2026, 2000], [2027, 2000], [2028, 1000], [2029, 0]]],
  ['N', 1234.56, 7, '2018-03-15', 1100, '2024-12-31', [[2017, 0], [2018, 128.62], [2019, 161.90], [2020, 161.89], [2021, 161.90], [2022, 161.90], [2023, 161.89], [2024, 161.90], [2025, 134.56], [2026, 0]]],
]

describe('le plan continué depuis un cumul repris — le calcul de la base, au centime (EXP58-Q5)', () => {
  const repris = (valeur: number, duree: number, mise: string, cumul: number, au: string) =>
    bien({ valeur, duree_annees: duree, date_acquisition: mise, cumul_repris: cumul, cumul_repris_au: au })

  it.each(TABLE_CONTINUEE)('%s : %s € sur %s ans mis en service le %s, %s € repris au %s', (_n, valeur, duree, mise, cumul, au, attendues) => {
    const b = repris(valeur, duree, mise, cumul, au)
    for (const [annee, montant] of attendues) expect([annee, dotationDeLExercice(b, annee)]).toEqual([annee, montant])
  })

  it('rend le cumul repris EXACT à son jour, la valeur exacte à la fin du plan, sans annuité de rattrapage', () => {
    for (const [, valeur, duree, mise, cumul, au, attendues] of TABLE_CONTINUEE) {
      const b = repris(valeur, duree, mise, cumul, au)
      expect(amortissementCumuleCentimes(b, rang360(au))).toBe(BigInt(Math.round(cumul * 100)))
      expect(amortissementCumuleCentimes(b, rang360('2060-12-31'))).toBe(BigInt(Math.round(valeur * 100)))
      // Les dotations d'après le cumul font la valeur nette restante, au centime.
      const apres = attendues.filter(([annee]) => annee > Number(au.slice(0, 4))).reduce((s, [, m]) => s + Math.round(m * 100), 0)
      expect(apres).toBe(Math.round(valeur * 100) - Math.round(cumul * 100))
    }
  })

  // La règle : la valeur nette restante sur les jours qui restent du plan. A : 2 800 € sur 794 jours (du 1er janvier 2025 au
  // 14 mars 2027, en 30/360) — 2 800 × 360 ÷ 794 = 1 269,52 € en 2025.
  it('répartit la valeur nette restante sur les jours qui restent du plan', () => {
    const a = repris(4800, 5, '2022-03-15', 2000, '2024-12-31')
    expect(rang360('2022-03-15') + 360 * 5 - (rang360('2024-12-31') + 1)).toBe(794)
    expect(dotationDeLExercice(a, 2025)).toBe(1269.52)
  })

  it('un cumul nul d’un bien mis en service après lui : le calcul d’hier, à l’identique', () => {
    const d = repris(12000, 5, '2025-07-01', 0, '2024-12-31')
    for (let annee = 2024; annee <= 2031; annee++) expect(dotationDeLExercice(d, annee)).toBe(dotationDeLExercice(bien({ valeur: 12000, duree_annees: 5, date_acquisition: '2025-07-01' }), annee))
  })

  // SANS CUMUL REPRIS, LE CALCUL D'HIER : la table relevée en base le 01/10/2026 tient, et un cumul nul ou absent des deux
  // colonnes (une ligne d'avant la migration) ne change rien.
  it('sans cumul repris, la table de la base d’hier, au centime — colonnes absentes ou nulles', () => {
    for (const [valeur, duree, mise, attendues] of TABLE_BASE) {
      for (const o of [{}, { cumul_repris: null, cumul_repris_au: null }] as Partial<Immobilisation>[]) {
        const b = bien({ valeur, duree_annees: duree, date_acquisition: mise, ...o })
        for (const [annee, montant] of attendues) expect([annee, dotationDeLExercice(b, annee)]).toEqual([annee, montant])
      }
    }
  })

  // Le texte de la migration préparée porte la formule que le module redit (et la garde de fin, la valeur du cas A).
  it('suit le texte de la fonction SQL préparée', () => {
    const sql = fichiersPrepares().find((f) => /_cumul_repris_des_biens\.sql$/.test(f.chemin))?.texte
      ?? fichiersDuSchema().find((f) => /_cumul_repris_des_biens\.sql$/.test(f.chemin))!.texte
    expect(sql).toContain('when p_rang < r.repris')
    expect(sql).toContain('(2 * r.cumul * least(greatest(p_rang - r.service + 1, 0), r.repris - r.service + 1)::bigint\n'
      + '                      + (r.repris - r.service + 1)) / (2 * (r.repris - r.service + 1))::bigint')
    expect(sql).toContain('else r.cumul + (2 * (r.valeur - r.cumul) * least(greatest(p_rang - s.debut + 1, 0), s.jours)::bigint + s.jours)\n'
      + '                   / (2 * s.jours)::bigint')
    expect(sql).toContain('lateral (select greatest(r.repris + 1, r.service) as debut,\n'
      + '                       greatest(r.service + 360 * p_duree - greatest(r.repris + 1, r.service), 1) as jours) as s')
    expect(sql).toContain("public.dotation_amortissement_continue(4800, 5, date '2022-03-15', 2000, date '2024-12-31', 2025) is distinct from 1269.52")
  })
})

describe('planAmortissement — continué depuis un cumul repris', () => {
  const repris = (o: Partial<Immobilisation>) => bien({ valeur: 4800, duree_annees: 5, date_acquisition: '2022-03-15', cumul_repris: 2000, cumul_repris_au: '2024-12-31', ...o })

  it('commence l’année qui suit le cumul, et finit l’année du dernier jour du plan, à la valeur exacte', () => {
    expect(planAmortissement(repris({}))).toEqual([
      { annee: 2025, dotation: 1269.52, cumul: 3269.52, valeurNette: 1530.48 },
      { annee: 2026, dotation: 1269.52, cumul: 4539.04, valeurNette: 260.96 },
      { annee: 2027, dotation: 260.96, cumul: 4800, valeurNette: 0 },
    ])
  })

  it('un bien entièrement amorti à la reprise garde une ligne, à dotation nulle — le plan fini comme le plan qui court', () => {
    expect(planAmortissement(repris({ cumul_repris: 4800 }))).toEqual([{ annee: 2025, dotation: 0, cumul: 4800, valeurNette: 0 }])
    expect(planAmortissement(bien({ valeur: 600, duree_annees: 1, date_acquisition: '2023-01-01', cumul_repris: 600, cumul_repris_au: '2024-12-31' })))
      .toEqual([{ annee: 2025, dotation: 0, cumul: 600, valeurNette: 0 }])
  })

  it('un bien mis en service après le cumul commence à sa mise en service : le tableau d’hier', () => {
    const tardif = { valeur: 12000, duree_annees: 5, date_acquisition: '2024-11-02', date_mise_en_service: '2025-07-01' }
    expect(planAmortissement(bien({ ...tardif, cumul_repris: 0, cumul_repris_au: '2024-12-31' }))).toEqual(planAmortissement(bien(tardif)))
  })
})

describe('refusDuCumulRepris — un cumul repris qui n’est le départ d’aucun plan, les mots de la base', () => {
  it('se tait sans cumul, et sur un cumul daté du 31 décembre qui précède l’année de l’ouverture', () => {
    expect(refusDuCumulRepris(bien(), '2025-01-01')).toBeNull()
    expect(refusDuCumulRepris(bien({ cumul_repris: 100, cumul_repris_au: '2024-12-31' }), '2025-01-01')).toBeNull()
    // Une ouverture qui n'est pas un 1er janvier : le 31 décembre qui précède son année.
    expect(dateDuCumulRepris('2025-03-01')).toBe('2024-12-31')
    expect(refusDuCumulRepris(bien({ cumul_repris: 100, cumul_repris_au: '2024-12-31' }), '2025-03-01')).toBeNull()
  })

  it('refuse un cumul daté d’un autre jour, et dans un dossier sans ouverture', () => {
    expect(refusDuCumulRepris(bien({ cumul_repris: 100, cumul_repris_au: '2023-12-31' }), '2025-01-01'))
      .toBe('Le cumul repris de ce bien est daté du 31/12/2023 : l’ouverture du dossier, le 01/01/2025, en demande un au 31/12/2024.')
    expect(refusDuCumulRepris(bien({ cumul_repris: 100, cumul_repris_au: '2024-12-31' }), null))
      .toBe('Le cumul repris de ce bien, au 31/12/2024, suppose un dossier ouvert par une balance reprise : ce dossier n’en a pas.')
  })

  // Une apostrophe se double en SQL, se courbe à l'écran : comparées, elles sont la même.
  const sansApostrophes = (s: string) => s.replace(/''/g, "'").replace(/’/g, "'")
  it('dit les phrases que la fonction préparée lève, dans le même ordre que ses refus', () => {
    const sql = sansApostrophes(fichiersPrepares().find((f) => /_cumul_repris_des_biens\.sql$/.test(f.chemin))?.texte
      ?? fichiersDuSchema().find((f) => /_cumul_repris_des_biens\.sql$/.test(f.chemin))!.texte)
    expect(sql).toContain("'Le cumul repris de ce bien, au %, suppose un dossier ouvert par une balance reprise : ce dossier n'en a pas.'")
    expect(sql).toContain("'Le cumul repris de ce bien est daté du % : l'ouverture du dossier, le %, en demande un au %.'")
    // Le refus du cumul vient avant celui de la nature, comme dans `refusDotation`.
    expect(sql.indexOf('Le cumul repris de ce bien est daté du')).toBeLessThan(sql.indexOf('Choisissez la nature de ce bien'))
  })

  it('refusDotation le dit avant la nature, et seulement quand la dotation s’écrirait', () => {
    const perime = bien({ nature_id: null, cumul_repris: 100, cumul_repris_au: '2023-12-31' })
    expect(refusDotation(perime, 2025, 2026, [], undefined, '2025-01-01', null))
      .toBe('Le cumul repris de ce bien est daté du 31/12/2023 : l’ouverture du dossier, le 01/01/2025, en demande un au 31/12/2024.')
    // Avant l'ouverture, rien ne s'écrit : aucun refus.
    expect(refusDotation(perime, 2024, 2026, [{ statut: 'proposee' }], undefined, '2025-01-01', null)).toBeNull()
  })
})

describe('dotationsDuRegistre — un bien qui porte un cumul repris', () => {
  const repris = bien({ valeur: 4800, duree_annees: 5, date_acquisition: '2022-03-15', cumul_repris: 2000, cumul_repris_au: '2024-12-31' })
  const etats = (r: ReturnType<typeof dotationsDuRegistre>) => r.map((d) => [d.annee, d.etat, d.montant, d.refus])

  it('compose la dotation du plan continué à partir de l’ouverture, et rien avant', () => {
    expect(etats(dotationsDuRegistre([repris], [INFORMATIQUE], [], '2025-01-01', 2026, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES))).toEqual([
      [2025, 'a_ecrire', 1269.52, null], [2026, 'a_ecrire', 1269.52, null],
    ])
    expect(ecritureDeLaDotation(repris, '218300', 2025, '2025-01-01', PLAN_PAR_DEFAUT).map((l) => l.montant)).toEqual([1269.52, 1269.52])
  })

  it('dit à réécrire une dotation écrite sur le recalcul d’hier, une fois le cumul repris saisi', () => {
    const sansCumul = bien({ valeur: 4800, duree_annees: 5, date_acquisition: '2022-03-15' })
    expect(dotationDeLExercice(sansCumul, 2025)).toBe(960)
    expect(etats(dotationsDuRegistre([repris], [INFORMATIQUE], dotationEcrite(2025, 960), '2025-01-01', 2025, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)))
      .toEqual([[2025, 'a_reecrire', 1269.52, null]])
  })

  it('un cumul daté d’un autre jour se réclame, sans s’écrire, et dit pourquoi', () => {
    const perime = { ...repris, cumul_repris_au: '2023-12-31' }
    const r = dotationsDuRegistre([perime], [INFORMATIQUE], [], '2025-01-01', 2026, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)
    expect(r.map((d) => [d.annee, d.etat])).toEqual([[2025, 'a_ecrire'], [2026, 'a_ecrire']])
    expect(r.every((d) => d.refus?.startsWith('Le cumul repris de ce bien est daté du 31/12/2023'))).toBe(true)
    expect(dotationsEnDefaut(r, 2026).map((d) => d.annee)).toEqual([2025])
  })
})

describe('dotationSurPeriode — la charge d’une période, pour la situation intermédiaire', () => {
  const b = bien({ valeur: 12000, duree_annees: 5, date_acquisition: '2025-01-01' })

  it('vaut la dotation de l’exercice sur l’année civile entière', () => {
    expect(dotationSurPeriode(b, '2026-01-01', '2026-12-31')).toBe(dotationDeLExercice(b, 2026))
  })

  it('rapporte la dotation au mois de janvier, et au 28 février en mois de trente jours', () => {
    expect(dotationSurPeriode(b, '2026-01-01', '2026-01-31')).toBe(200)
    expect(dotationSurPeriode(b, '2026-01-01', '2026-02-28')).toBe(386.67)
  })

  it('compte une période à cheval sur deux exercices, sans rien supposer de l’année', () => {
    expect(dotationSurPeriode(b, '2025-07-01', '2026-06-30')).toBe(2400)
  })

  it('ne compte rien avant la mise en service, ni sur une période à l’envers', () => {
    const tardif = bien({ valeur: 12000, duree_annees: 5, date_acquisition: '2026-12-15' })
    expect(dotationSurPeriode(tardif, '2026-01-01', '2026-06-30')).toBe(0)
    expect(dotationSurPeriode(tardif, '2026-01-01', '2026-12-31')).toBe(106.67)
    expect(dotationSurPeriode(b, '2026-06-30', '2026-01-01')).toBe(0)
  })
})

describe('planAmortissement', () => {
  it('ajoute l’exercice du reliquat quand la mise en service n’est pas un 1er janvier', () => {
    expect(planAmortissement(bien())).toEqual([
      { annee: 2025, dotation: 200, cumul: 200, valeurNette: 1000 },
      { annee: 2026, dotation: 400, cumul: 600, valeurNette: 600 },
      { annee: 2027, dotation: 400, cumul: 1000, valeurNette: 200 },
      { annee: 2028, dotation: 200, cumul: 1200, valeurNette: 0 },
    ])
  })

  it('tient dans la durée exacte quand le bien est mis en service un 1er janvier', () => {
    expect(planAmortissement(bien({ date_acquisition: '2025-01-01' })).map((a) => a.annee)).toEqual([2025, 2026, 2027])
  })

  it('garde un exercice à dotation nulle au milieu du tableau', () => {
    const minuscule = bien({ valeur: 0.01, duree_annees: 5, date_acquisition: '2025-01-01' })
    expect(planAmortissement(minuscule).map((a) => [a.annee, a.dotation])).toEqual([[2025, 0], [2026, 0], [2027, 0.01]])
  })
})

// LA TABLE DU COMPTE D'AMORTISSEMENT, RELEVÉE EN BASE le 09/10/2026 par `compte_amortissement`, après la migration
// `compte_amortissement_meme_ventilation` : la base REFUSE une dotation qui ne crédite pas ce compte, donc un écart ici
// est une dotation juste refusée en production. Les huit natures communes (sixième chiffre nul : le compte d'avant), un
// sixième chiffre significatif (le défaut corrigé), et quatre formes que la contrainte des natures refuse aujourd'hui
// (quatre, sept et huit chiffres), où les deux côtés doivent encore s'accorder.
const COMPTES_AMORTISSEMENT_BASE: [string, string][] = [
  ['200000', '280000'], ['201000', '280100'], ['201100', '280110'], ['205000', '280500'], ['205010', '280501'],
  ['205011', '2805011'], ['210000', '281000'], ['211000', '281100'], ['212000', '281200'], ['213100', '281310'],
  ['213500', '281350'], ['215400', '281540'], ['215410', '281541'], ['218000', '281800'], ['218100', '281810'],
  ['218200', '281820'], ['2183', '281830'], ['218300', '281830'], ['218301', '2818301'], ['218310', '281831'],
  ['2183100', '281831'], ['21831000', '281831'], ['21831001', '281831001'], ['218311', '2818311'], ['218319', '2818319'],
  ['218400', '281840'], ['218700', '281870'], ['219999', '2819999'],
]

describe('compteAmortissement — 28 suivi du compte sans son 2, comme `compte_amortissement` en base', () => {
  it('rend le compte du plan comptable', () => {
    expect(compteAmortissement('218300')).toBe('281830')
    expect(compteAmortissement('205000')).toBe('280500')
    expect(compteAmortissement('215400')).toBe('281540')
    expect(compteAmortissement('218000')).toBe('281800')
  })

  // « Même ventilation que celle du compte 21 » (PCG, art. 1121-1, compte 281) : deux comptes de biens qui ne diffèrent
  // que par leur sixième chiffre gardent deux comptes d'amortissement. Tronqué, 218310 et 218311 rendaient tous deux 281831.
  it('garde le sixième chiffre quand il est significatif', () => {
    expect(compteAmortissement('218310')).toBe('281831')
    expect(compteAmortissement('218311')).toBe('2818311')
    expect(new Set(['218310', '218311', '218319'].map(compteAmortissement)).size).toBe(3)
  })

  it.each(COMPTES_AMORTISSEMENT_BASE)('%s : le compte que la base attend, %s', (compte, attendu) => {
    expect(compteAmortissement(compte)).toBe(attendu)
  })

  it('suit le texte de la fonction SQL exportée', () => {
    expect(derniereDefinitionSql('compte_amortissement')).toContain(
      "select rpad(v.compte, greatest(length(v.compte), 6), '0')\n  from (select rtrim('28' || substr(p_compte, 2), '0') as compte) as v",
    )
  })

  it('porte un libellé, que la balance et le FEC reprennent', () => {
    expect(libelleCompteTenu(COMPTE_DOTATIONS_AMORTISSEMENTS)).toBe('Dotations aux amortissements des immobilisations')
    expect(libelleCompteTenu('281830')).toBe('Amortissements du matériel de bureau et matériel informatique')
    expect(libelleCompteTenu('281700')).toBe('Amortissements des immobilisations corporelles')
    expect(libelleCompteTenu('280700')).toBe('Amortissements des immobilisations incorporelles')
    // Un compte de catégorie n'en a pas ici : c'est la catégorie qui le nomme.
    expect(libelleCompteTenu('606100')).toBeNull()
  })
})

describe('ecritureDeLaDotation', () => {
  it('débite le 681100 et crédite le compte d’amortissement du bien, au montant de la dotation', () => {
    expect(ecritureDeLaDotation(bien(), '218300', 2025, null, PLAN_PAR_DEFAUT)).toEqual([
      { compte: '681100', sens: 'debit', montant: 200, libelle: 'Dotation 2025 — Ordinateur portable' },
      { compte: '281830', sens: 'credit', montant: 200, libelle: 'Dotation 2025 — Ordinateur portable' },
    ])
  })

  it('n’écrit rien quand la dotation est nulle — avant la mise en service, après la durée', () => {
    expect(ecritureDeLaDotation(bien(), '218300', 2024, null, PLAN_PAR_DEFAUT)).toEqual([])
    expect(ecritureDeLaDotation(bien(), '218300', 2029, null, PLAN_PAR_DEFAUT)).toEqual([])
  })

  it('n’écrit rien pour un exercice que l’ouverture du dossier a déjà repris', () => {
    expect(dotationAEcrire(bien(), 2025, '2026-01-01')).toBe(0)
    expect(ecritureDeLaDotation(bien(), '218300', 2025, '2026-01-01', PLAN_PAR_DEFAUT)).toEqual([])
    expect(dotationAEcrire(bien(), 2026, '2026-01-01')).toBe(400)
  })
})

describe('refusDotation — les refus de la base, dits avant le clic, dans son ordre', () => {
  it('refuse un exercice à venir', () => {
    expect(refusDotation(bien(), 2027, 2026, [], INFORMATIQUE, null, null)).toBe('La dotation d’un exercice à venir ne s’écrit pas encore.')
  })

  it('refuse de remplacer une dotation validée', () => {
    expect(refusDotation(bien(), 2025, 2026, [{ statut: 'validee' }], INFORMATIQUE, null, null))
      .toBe('La dotation 2025 de ce bien est validée : elle ne se remplace plus.')
  })

  it('demande la nature d’un bien qui doit une dotation, et pas d’un bien qui n’en doit pas', () => {
    expect(refusDotation(bien({ nature_id: null }), 2025, 2026, [], undefined, null, null)).toBe(REFUS_DOTATION_SANS_NATURE)
    expect(refusDotation(bien({ nature_id: null }), 2024, 2026, [{ statut: 'proposee' }], undefined, null, null)).toBeNull()
  })

  it('ne compose pas d’écriture sur une nature qu’il n’a pas lue', () => {
    expect(refusDotation(bien(), 2025, 2026, [], undefined, null, null)).toBe('La nature de ce bien est introuvable.')
  })

  it('laisse passer la dotation d’un bien qui a sa nature', () => {
    expect(refusDotation(bien(), 2026, 2026, [{ statut: 'proposee' }], INFORMATIQUE, null, null)).toBeNull()
  })

  // Une apostrophe se double en SQL, se courbe à l'écran : comparées, elles sont la même.
  const sansApostrophes = (s: string) => s.replace(/''/g, "'").replace(/’/g, "'")
  // La DERNIÈRE définition, celle que la base exécute — la première lue jusqu'ici aurait gardé le 681100 en dur après
  // l'étape PC2 (ligne 43), qui le lit dans le plan du dossier par la CLÉ de son rôle.
  it('dit les phrases que la fonction SQL exportée lève', () => {
    const sql = sansApostrophes(derniereDefinitionSql('ecrire_dotation_amortissement'))
    for (const phrase of [
      'La dotation d’un exercice à venir ne s’écrit pas encore.', REFUS_DOTATION_SANS_NATURE,
      'La nature de ce bien est introuvable.', 'de ce bien est validée : elle ne se remplace plus.',
    ]) expect(sql).toContain(sansApostrophes(phrase))
    expect(sql).toContain("v_compte_dotations := public.compte_du_role(v_immo.dossier_id, 'dotations_amortissements');")
    expect(PLAN_PAR_DEFAUT.dotations_amortissements).toBe(COMPTE_DOTATIONS_AMORTISSEMENTS)
    expect(sql).toContain("(v_compte_dotations, 'debit', v_montant)")
    expect(sql).toContain('v_compte_amortissement := public.compte_amortissement(v_compte_immobilisation);')
  })
})

describe('dotationConforme — au centime, sans tolérance', () => {
  const attendues = ecritureDeLaDotation(bien(), '218300', 2025, null, PLAN_PAR_DEFAUT)

  it('reconnaît l’écriture de la base, dans n’importe quel ordre', () => {
    expect(dotationConforme(dotationEcrite(2025, 200), attendues, 2025)).toBe(true)
    expect(dotationConforme([...dotationEcrite(2025, 200)].reverse(), attendues, 2025)).toBe(true)
  })

  it('refuse un centime d’écart, un autre compte, un autre sens, une autre date, une ligne de trop', () => {
    expect(dotationConforme(dotationEcrite(2025, 200.01), attendues, 2025)).toBe(false)
    expect(dotationConforme([dotationEcrite(2025, 200)[0], ecriture({ compte: '281800', sens: 'credit' })], attendues, 2025)).toBe(false)
    expect(dotationConforme(dotationEcrite(2025, 200).map((e) => ({ ...e, sens: e.sens === 'debit' ? 'credit' as const : 'debit' as const })), attendues, 2025)).toBe(false)
    expect(dotationConforme(dotationEcrite(2025, 200, { date: '2025-12-30' }), attendues, 2025)).toBe(false)
    expect(dotationConforme([...dotationEcrite(2025, 200), ecriture({ id: 'trop', montant: 0.01 })], attendues, 2025)).toBe(false)
  })
})

describe('dotationsDuRegistre — chaque exercice du registre comparé au brouillon', () => {
  const etats = (r: ReturnType<typeof dotationsDuRegistre>) => r.map((d) => [d.annee, d.etat, d.montant])

  it('rend chaque exercice de la mise en service à l’exercice en cours, à écrire tant que rien n’est écrit', () => {
    expect(etats(dotationsDuRegistre([bien()], [INFORMATIQUE], [], null, 2026, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES))).toEqual([
      [2025, 'a_ecrire', 200], [2026, 'a_ecrire', 400],
    ])
  })

  it('reconnaît une dotation écrite', () => {
    const r = dotationsDuRegistre([bien()], [INFORMATIQUE], dotationEcrite(2025, 200), null, 2026, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)
    expect(etats(r)).toEqual([[2025, 'ecrite', 200], [2026, 'a_ecrire', 400]])
    expect(r[0].presentes).toHaveLength(2)
  })

  it('dit à réécrire une dotation que le registre a changée depuis — la valeur, la mise en service', () => {
    expect(etats(dotationsDuRegistre([bien({ valeur: 1500 })], [INFORMATIQUE], dotationEcrite(2025, 200), null, 2025, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)))
      .toEqual([[2025, 'a_reecrire', 250]])
    expect(etats(dotationsDuRegistre([bien({ date_mise_en_service: '2025-10-01' })], [INFORMATIQUE], dotationEcrite(2025, 200), null, 2025, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)))
      .toEqual([[2025, 'a_reecrire', 100]])
  })

  it('dit à réécrire une dotation sur le compte d’une autre nature', () => {
    const mobilier: NatureImmobilisation = { ...INFORMATIQUE, id: 'n-mob', compte_immobilisation: '218400' }
    expect(etats(dotationsDuRegistre([bien({ nature_id: 'n-mob' })], [INFORMATIQUE, mobilier], dotationEcrite(2025, 200), null, 2025, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)))
      .toEqual([[2025, 'a_reecrire', 200]])
  })

  it('dit à retirer une dotation que le calcul ne donne plus, même hors de la plage du registre', () => {
    // La mise en service repoussée en 2026 : la dotation 2025 n'a plus lieu d'être.
    const r = dotationsDuRegistre([bien({ date_mise_en_service: '2026-01-01' })], [INFORMATIQUE], dotationEcrite(2025, 200), null, 2026, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)
    expect(etats(r)).toEqual([[2025, 'a_retirer', 0], [2026, 'a_ecrire', 400]])
    expect(r[0].attendues).toEqual([])
  })

  it('dit à retirer une dotation écrite pour un exercice que l’ouverture du dossier a repris', () => {
    expect(etats(dotationsDuRegistre([bien()], [INFORMATIQUE], dotationEcrite(2025, 200), '2026-01-01', 2026, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)))
      .toEqual([[2025, 'a_retirer', 0], [2026, 'a_ecrire', 400]])
  })

  it('ne rend rien avant l’ouverture quand rien n’y est écrit', () => {
    expect(etats(dotationsDuRegistre([bien()], [INFORMATIQUE], [], '2026-01-01', 2026, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES))).toEqual([[2026, 'a_ecrire', 400]])
  })

  it('distingue une dotation VALIDÉE qui ne suit plus le registre', () => {
    const r = dotationsDuRegistre([bien({ valeur: 1500 })], [INFORMATIQUE], dotationEcrite(2025, 200, { statut: 'validee' }), null, 2025, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)
    expect(etats(r)).toEqual([[2025, 'validee', 250]])
    expect(r[0].refus).toBe('La dotation 2025 de ce bien est validée : elle ne se remplace plus.')
  })

  it('ne compose pas l’écriture d’un bien sans nature, et dit pourquoi', () => {
    const r = dotationsDuRegistre([bien({ nature_id: null })], [INFORMATIQUE], [], null, 2025, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)
    expect(etats(r)).toEqual([[2025, 'a_ecrire', 200]])
    expect(r[0].attendues).toBeNull()
    expect(r[0].refus).toBe(REFUS_DOTATION_SANS_NATURE)
  })

  it('ne rend rien d’un bien mis en service après l’exercice en cours', () => {
    expect(dotationsDuRegistre([bien({ date_acquisition: '2027-02-01' })], [INFORMATIQUE], [], null, 2026, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)).toEqual([])
  })

  it('ne mêle pas les dotations de deux biens', () => {
    const autre = bien({ id: 'i2', libelle: 'Bureau', date_acquisition: '2025-01-01' })
    const r = dotationsDuRegistre([bien(), autre], [INFORMATIQUE], dotationEcrite(2025, 200), null, 2025, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)
    expect(r.map((d) => [d.immobilisation.id, d.etat])).toEqual([['i1', 'ecrite'], ['i2', 'a_ecrire']])
  })

  // UN EXERCICE FIGÉ PAR LA VALIDATION (lib/validationExercice.ts) : sa dotation, écrite ou non, ne bouge plus. Elle est
  // rendue — l'écran dit ce qu'il en est —, marquée `figee`, frontière comprise : le 31 décembre du dernier exercice
  // validé l'est, le lendemain non.
  it('marque figée la dotation d’un exercice validé, frontière comprise', () => {
    const r = dotationsDuRegistre([bien()], [INFORMATIQUE], [], null, 2026, '2025-12-31', PLAN_PAR_DEFAUT, SORTIES_ABSENTES)
    expect(r.map((d) => [d.annee, d.etat, d.figee])).toEqual([[2025, 'a_ecrire', true], [2026, 'a_ecrire', false]])
    expect(dotationsDuRegistre([bien()], [INFORMATIQUE], [], null, 2026, '2025-12-30', PLAN_PAR_DEFAUT, SORTIES_ABSENTES).map((d) => d.figee)).toEqual([false, false])
    expect(dotationsDuRegistre([bien()], [INFORMATIQUE], [], null, 2026, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES).map((d) => d.figee)).toEqual([false, false])
  })

  it('garde l’état d’une dotation figée, pour que l’écran le dise', () => {
    const r = dotationsDuRegistre([bien()], [INFORMATIQUE], dotationEcrite(2025, 200, { statut: 'validee' }), null, 2026, '2025-12-31', PLAN_PAR_DEFAUT, SORTIES_ABSENTES)
    expect(r.map((d) => [d.annee, d.etat, d.figee])).toEqual([[2025, 'ecrite', true], [2026, 'a_ecrire', false]])
  })
})

describe('dotationsEnDefaut — ce que la Checklist réclame', () => {
  it('ne réclame la dotation à écrire que d’un exercice révolu, et toute dotation fausse', () => {
    const r = dotationsDuRegistre(
      [bien(), bien({ id: 'i2', valeur: 1500, date_acquisition: '2026-01-01' })], [INFORMATIQUE],
      dotationEcrite(2026, 999, { immobilisation_id: 'i2' }), null, 2026, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES,
    )
    expect(dotationsEnDefaut(r, 2026).map((d) => [d.immobilisation.id, d.annee, d.etat])).toEqual([
      ['i1', 2025, 'a_ecrire'],
      ['i2', 2026, 'a_reecrire'],
    ])
  })

  // Une dotation écrite qui suit le registre ne se réclame pas, même d'un exercice révolu : c'est l'état
  // qu'on attend de toutes.
  it('ne réclame pas une dotation écrite qui suit le registre', () => {
    const r = dotationsDuRegistre([bien()], [INFORMATIQUE], dotationEcrite(2025, 200), null, 2026, null, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)
    expect(r.map((d) => [d.annee, d.etat])).toEqual([[2025, 'ecrite'], [2026, 'a_ecrire']])
    expect(dotationsEnDefaut(r, 2026)).toEqual([])
  })

  // RIEN D'UN EXERCICE VALIDÉ, qu'elle y manque ou qu'elle diverge : la base n'y écrit plus, et un point que rien ne lève
  // resterait en erreur pour toujours. Le reste se réclame comme avant — le garde symétrique.
  it('ne réclame rien d’un exercice figé par la validation, et le reste comme avant', () => {
    const manquante = dotationsDuRegistre([bien()], [INFORMATIQUE], [], null, 2027, '2025-12-31', PLAN_PAR_DEFAUT, SORTIES_ABSENTES)
    expect(dotationsEnDefaut(manquante, 2027).map((d) => d.annee)).toEqual([2026])
    const divergente = dotationsDuRegistre(
      [bien({ valeur: 1500 })], [INFORMATIQUE], dotationEcrite(2025, 200, { statut: 'validee' }), null, 2026, '2025-12-31', PLAN_PAR_DEFAUT, SORTIES_ABSENTES,
    )
    expect(divergente.map((d) => [d.annee, d.etat])).toEqual([[2025, 'validee'], [2026, 'a_ecrire']])
    expect(dotationsEnDefaut(divergente, 2026)).toEqual([])
  })
})

describe('valeurSaisie — la valeur d’un bien telle que le formulaire la donne', () => {
  it('lit la virgule française comme le point', () => {
    expect(valeurSaisie('12000,50')).toBe(12000.5)
    expect(valeurSaisie(' 1200.25 ')).toBe(1200.25)
  })

  // Un champ vide n'est pas une valeur nulle : Number('') vaut 0, et ce zéro passerait pour une saisie.
  it.each(['', '   ', 'abc'])('rend NaN sur « %s », jamais un nombre', (texte) => {
    expect(valeurSaisie(texte)).toBeNaN()
  })
})

describe('refusBien — ce qu’on ne laisse pas enregistrer d’un bien', () => {
  const saisie = (o: Partial<Parameters<typeof refusBien>[0]> = {}) => ({
    libelle: 'Ordinateur', valeur: '1200', dateAcquisition: '2025-07-01', dateMiseEnService: '', duree: '3', ...o,
  })

  it('laisse passer un bien complet, mise en service vide ou postérieure', () => {
    expect(refusBien(saisie({ valeur: '1200' }))).toBeNull()
    expect(refusBien(saisie({ valeur: '1200,50', dateMiseEnService: '2025-09-01' }))).toBeNull()
    // Le jour même de l'acquisition : c'est le cas courant, pas une antériorité.
    expect(refusBien(saisie({ valeur: '1200', dateMiseEnService: '2025-07-01' }))).toBeNull()
  })

  it('refuse un libellé vide', () => {
    expect(refusBien(saisie({ libelle: '  ', valeur: '1200' }))).toBe('Donnez un libellé au bien.')
  })

  // La valeur arrive d'un champ numérique : vide quand le navigateur ne sait pas la lire.
  it.each(['', '0', '-5', 'abc'])('refuse la valeur « %s »', (valeur) => {
    expect(refusBien(saisie({ valeur }))).toBe('La valeur du bien doit être un montant positif.')
  })

  it('refuse une valeur au millième : la base l’exige au centime', () => {
    expect(refusBien(saisie({ valeur: '1200,005' }))).toBe('La valeur du bien se saisit au centime.')
  })

  it.each(['', '0', '2,5', '-1'])('refuse la durée « %s »', (duree) => {
    expect(refusBien(saisie({ valeur: '1200', duree }))).toBe('La durée d’amortissement est un nombre entier d’années, au moins un.')
  })

  it('refuse une date d’acquisition absente', () => {
    expect(refusBien(saisie({ valeur: '1200', dateAcquisition: '' }))).toBe('Donnez la date d’acquisition du bien.')
  })

  it('refuse une mise en service antérieure à l’acquisition', () => {
    expect(refusBien(saisie({ valeur: '1200', dateMiseEnService: '2025-06-30' })))
      .toBe('La mise en service ne précède pas l’acquisition : le bien serait amorti avant d’exister.')
  })
})

describe('refusNature — le compte d’une nature est un compte d’immobilisation', () => {
  const saisie = (o: Partial<Parameters<typeof refusNature>[0]> = {}) => ({ libelle: 'Matériel médical', duree: '7', compte: '215400', ...o })

  it.each(['215400', '205000', ' 218300 '])('laisse passer le compte « %s »', (compte) => {
    expect(refusNature(saisie({ compte }))).toBeNull()
  })

  // Un compte de charge, un compte d'immobilisation financière (27), un compte de cinq chiffres : aucun ne
  // donnerait un compte d'amortissement — et la base refuserait la nature.
  it.each(['606000', '271000', '21540', '2154000', '22000O'])('refuse le compte « %s »', (compte) => {
    expect(refusNature(saisie({ compte }))).toMatch(/^Le compte d’une nature est un compte d’immobilisation de six chiffres/)
  })

  it('suit la contrainte de la base, au caractère près', () => {
    const contrainte = fichiersDuSchema().map((f) => f.texte).join('\n')
      .match(/natures_immobilisation_compte_immobilisation_format CHECK \(\(compte_immobilisation ~ '([^']+)'::text\)\)/)
    expect(contrainte?.[1]).toBe('^2[01][0-9]{4}$')
    expect(FORMAT_COMPTE_IMMOBILISATION.source).toBe('^2[01]\\d{4}$')
  })

  it('refuse un nom vide et une durée qui n’est pas un entier d’au moins un an', () => {
    expect(refusNature(saisie({ libelle: '' }))).toBe('Donnez un nom à la nature.')
    expect(refusNature(saisie({ duree: '0' }))).toBe('La durée usuelle est un nombre entier d’années, au moins un.')
  })
})

// L'ÉCRITURE D'ACQUISITION (lib/ecritures.ts, `piecesAComptabiliser`) : la facture d'un bien s'écrit sur le
// compte d'immobilisation de sa nature — ou rien. `acquisitionsDesBiens` dit lequel, pièce par pièce.
describe('acquisitionsDesBiens — ce que la facture de chaque bien écrit', () => {
  const FAUTEUIL: NatureImmobilisation = {
    id: 'n-fauteuil', dossier_id: 'd1', libelle: 'Fauteuil de soins', duree_annees_defaut: 10, ordre: 3, compte_immobilisation: '215400',
  }

  it('rend le compte de la nature, qu’elle soit du cabinet ou du dossier', () => {
    const biens = [bien({ id: 'a', piece_id: 'pa' }), bien({ id: 'b', piece_id: 'pb', nature_id: 'n-fauteuil' })]
    expect([...acquisitionsDesBiens(biens, [INFORMATIQUE, FAUTEUIL], null)]).toEqual([
      ['pa', { compte: '218300', motif: null }], ['pb', { compte: '215400', motif: null }],
    ])
  })

  it('ne rend aucun compte pour un bien sans nature, ou d’une nature qu’on n’a pas lue — jamais un compte deviné', () => {
    // Présent et non absent : la pièce reste celle d'un BIEN, que la génération n'écrit pas — ni en charge sur
    // sa catégorie, ce que l'acquisition existe pour remplacer.
    const biens = [bien({ id: 'a', piece_id: 'pa', nature_id: null }), bien({ id: 'b', piece_id: 'pb', nature_id: 'n-inconnue' })]
    const acquisitions = acquisitionsDesBiens(biens, [INFORMATIQUE], null)
    expect([...acquisitions]).toEqual([
      ['pa', { compte: null, motif: 'sans_nature' }], ['pb', { compte: null, motif: 'sans_nature' }],
    ])
  })

  it('ignore un bien dont la facture a été supprimée : il n’a pas d’acquisition à écrire', () => {
    expect([...acquisitionsDesBiens([bien({ piece_id: null })], [INFORMATIQUE], null)]).toEqual([])
  })

  // UN DOSSIER REPRIS : la balance reprise porte déjà la valeur brute des biens acquis avant son ouverture, en
  // classe 2. L'acquisition d'un tel bien ne s'écrit pas — la règle de ses dotations d'avant l'ouverture.
  it('n’écrit pas l’acquisition d’un bien acquis avant l’ouverture, nature connue ou pas', () => {
    const biens = [
      bien({ id: 'a', piece_id: 'pa', date_acquisition: '2025-12-31' }),
      bien({ id: 'b', piece_id: 'pb', date_acquisition: '2021-03-15', nature_id: null }),
    ]
    expect([...acquisitionsDesBiens(biens, [INFORMATIQUE], '2026-01-01')]).toEqual([
      ['pa', { compte: null, motif: 'repris' }], ['pb', { compte: null, motif: 'repris' }],
    ])
  })

  it('écrit celle d’un bien acquis le jour de l’ouverture, ou après : la balance reprise est celle de la veille', () => {
    const biens = [
      bien({ id: 'a', piece_id: 'pa', date_acquisition: '2026-01-01' }),
      bien({ id: 'b', piece_id: 'pb', date_acquisition: '2026-02-15' }),
    ]
    expect([...acquisitionsDesBiens(biens, [INFORMATIQUE], '2026-01-01')]).toEqual([
      ['pa', { compte: '218300', motif: null }], ['pb', { compte: '218300', motif: null }],
    ])
  })

  it('ne tient un bien pour repris que s’il y a une ouverture', () => {
    expect(bienRepris(bien({ date_acquisition: '2001-01-01' }), null)).toBe(false)
    expect(bienRepris(bien({ date_acquisition: '2025-12-31' }), '2026-01-01')).toBe(true)
    expect(bienRepris(bien({ date_acquisition: '2026-01-01' }), '2026-01-01')).toBe(false)
  })
})

// L'acquisition s'écrit au montant de la FACTURE, les dotations sur la valeur du REGISTRE : quand les deux
// diffèrent, le compte du bien ne se recoupe plus avec son amortissement.
describe('montantDeFactureDifferent — la valeur d’un bien qui ne suit plus sa facture', () => {
  const facture = { montant_ht: 1000, montant_tva: 200, montant_ttc: 1200 }

  it('se tait sur un bien enregistré au montant retenu de sa facture', () => {
    expect(montantDeFactureDifferent(bien({ valeur: 1000 }), facture, true, null)).toBeNull()
    expect(montantDeFactureDifferent(bien({ valeur: 1200 }), facture, false, null)).toBeNull()
  })

  it('rend le montant de la facture quand la valeur en diffère — le hors taxe pour un dossier assujetti', () => {
    // Un bien enregistré au TTC sur un dossier assujetti : il amortit une TVA que le dossier récupère.
    expect(montantDeFactureDifferent(bien({ valeur: 1200 }), facture, true, null)).toBe(1000)
    expect(montantDeFactureDifferent(bien({ valeur: 1000 }), facture, false, null)).toBe(1200)
  })

  it('compare au centime, pas au flottant près', () => {
    // 0,1 + 0,2 ne vaut pas 0,3 en flottants : la comparaison se fait en centimes entiers.
    expect(montantDeFactureDifferent(bien({ valeur: 0.3 }), { montant_ht: null, montant_tva: null, montant_ttc: 0.1 + 0.2 }, false, null)).toBeNull()
    expect(montantDeFactureDifferent(bien({ valeur: 1000.01 }), facture, true, null)).toBe(1000)
  })

  it('n’a rien à comparer sans facture lue ni sans montant', () => {
    expect(montantDeFactureDifferent(bien({ valeur: 1000 }), undefined, true, null)).toBeNull()
    expect(montantDeFactureDifferent(bien({ valeur: 1000 }), { montant_ht: null, montant_tva: null, montant_ttc: null }, true, null)).toBeNull()
  })

  // Un bien repris : son acquisition ne s'écrit pas, la balance reprise porte sa valeur — la facture n'a donc
  // rien à recouper avec le registre. Signaler l'écart ferait corriger une valeur que rien n'écrit.
  it('se tait sur un bien acquis avant l’ouverture du dossier, et parle sur le même acquis après', () => {
    const ancien = bien({ valeur: 1200, date_acquisition: '2024-05-02' })
    expect(montantDeFactureDifferent(ancien, facture, true, '2026-01-01')).toBeNull()
    expect(montantDeFactureDifferent(ancien, facture, true, '2024-01-01')).toBe(1000)
  })
})

// UN BIEN REPRIS, INSCRIT SANS PIÈCE (IMMO-Q2, relecture des immobilisations du 03/11/2026, D6) : acquis avant l'ouverture du
// dossier, que la balance reprise porte — sa facture perdue, ou immobilisé sous 500 € par l'ancien logiciel. Ce que l'écran
// refuse avant le clic, et ce qui distingue ce bien d'un bien dont le justificatif a été supprimé.
describe('refusBienRepris — un bien acquis avant l’ouverture, sans pièce', () => {
  const saisie = {
    libelle: 'Fauteuil fictif', natureId: 'n-med', valeur: '4800', dateAcquisition: '2022-03-15', dateMiseEnService: '', duree: '5',
  }

  it('accepte un bien acquis la veille de l’ouverture', () => {
    expect(refusBienRepris({ ...saisie, dateAcquisition: '2024-12-31' }, '2025-01-01')).toBeNull()
  })

  it('refuse un bien acquis le jour de l’ouverture ou après : il s’inscrit depuis sa facture', () => {
    expect(refusBienRepris({ ...saisie, dateAcquisition: '2025-01-01' }, '2025-01-01')).toBe(
      'Un bien repris est acquis avant l’ouverture du dossier, le 01/01/2025 : un bien acquis depuis s’inscrit depuis sa facture, parmi les candidates.')
  })

  it('refuse sans balance reprise : rien n’est repris', () => {
    expect(refusBienRepris(saisie, null)).toMatch(/^Un bien repris s’inscrit dans un dossier ouvert par une balance reprise/)
  })

  it('demande la nature, qui donne le compte, et redit les refus d’un bien', () => {
    expect(refusBienRepris({ ...saisie, natureId: '' }, '2025-01-01')).toBe('Choisissez la nature du bien : c’est elle qui donne son compte d’amortissement.')
    expect(refusBienRepris({ ...saisie, valeur: '0' }, '2025-01-01')).toBe(refusBien({ ...saisie, valeur: '0' }))
    expect(refusBienRepris({ ...saisie, dateAcquisition: '' }, '2025-01-01')).toBe('Donnez la date d’acquisition du bien.')
  })
})

describe('bienReprisSansPiece', () => {
  it('un bien sans pièce acquis avant l’ouverture, pas un bien qui a sa facture ni un bien acquis depuis', () => {
    expect(bienReprisSansPiece({ piece_id: null, date_acquisition: '2024-06-01' }, '2025-01-01')).toBe(true)
    expect(bienReprisSansPiece({ piece_id: 'p1', date_acquisition: '2024-06-01' }, '2025-01-01')).toBe(false)
    expect(bienReprisSansPiece({ piece_id: null, date_acquisition: '2025-01-01' }, '2025-01-01')).toBe(false)
    expect(bienReprisSansPiece({ piece_id: null, date_acquisition: '2024-06-01' }, null)).toBe(false)
  })
})

describe('Filet du 01/01/2027 — les bornes des amortissements (30/360, le cumul arrondi, pas l’annuité)', () => {
  it('refusBien et refusBienRepris acceptent une durée d’un an, pile sur la borne « au moins un »', () => {
    const saisie = { libelle: 'Logiciel', valeur: '1200', dateAcquisition: '2026-03-01', dateMiseEnService: '', duree: '1' }
    expect(refusBien(saisie)).toBeNull()
    expect(refusBienRepris({ ...saisie, natureId: 'n-info', dateAcquisition: '2024-12-31' }, '2025-01-01')).toBeNull()
    // Un logiciel de 1 200 € sur un an, acquis le 01/03/2026 : 1 200 × 300 / 360 = 1 000,00 € en 2026, 200,00 € en 2027.
    const logiciel = bien({ valeur: 1200, duree_annees: 1, date_acquisition: '2026-03-01' })
    expect([dotationDeLExercice(logiciel, 2026), dotationDeLExercice(logiciel, 2027)]).toEqual([1000, 200])
  })

  it('refusNature accepte une durée usuelle d’un an', () => {
    expect(refusNature({ libelle: 'Logiciels', duree: '1', compte: '205000' })).toBeNull()
  })

  it('dotationSurPeriode d’un seul jour : l’écart du cumul de ce jour et de la veille', () => {
    // 12 000 € sur 5 ans depuis le 01/01/2025 : au 01/01/2026, rang 361, 1 200 000 × 361 / 1 800 = 240 666,7 → 240 667 c ;
    // au 31/12/2025, 240 000 c : la charge du jour est de 6,67 €.
    expect(dotationSurPeriode(bien({ valeur: 12000, duree_annees: 5, date_acquisition: '2025-01-01' }), '2026-01-01', '2026-01-01')).toBe(6.67)
  })
})
