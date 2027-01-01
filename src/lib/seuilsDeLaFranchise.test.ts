import { describe, expect, it } from 'vitest'
import { formatMoney } from './format'
import {
  debutLu, detailDeLaFranchise, exerciceDeLaFranchise, jugerLaFranchise, nombreDeConstats, premierJourAuDela, prorataDuSeuil,
  RESERVE_DU_PRORATA, RESERVE_SANS_DEBUT, SEUILS_DE_LA_FRANCHISE, type DebutDeLaFranchise, type EntreesDeLaFranchise,
  type SourcesDeLaFranchise,
} from './seuilsDeLaFranchise'

// TVA-179 à TVA-182 (CGI, art. 293 B, version en vigueur depuis le 01/03/2025) : le dépassement des seuils de la franchise en base,
// constaté sur les recettes de l'onglet Estimation. Les recettes d'essai : des encaissements datés, en euros.

const SANS_DEBUT: DebutDeLaFranchise = { etat: 'lu', date: null }

function sources(recettes: readonly [string, number][], debutActivite: DebutDeLaFranchise = SANS_DEBUT): SourcesDeLaFranchise {
  return {
    etat: 'lues', dossierId: 'd1', debutActivite, soinsRembourses: () => 0,
    chiffreDAffaires: (debut, fin) => Math.round(recettes.filter(([d]) => d >= debut && d <= fin).reduce((s, [, m]) => s + m, 0) * 100),
  }
}

function entrees(o: Partial<EntreesDeLaFranchise>): EntreesDeLaFranchise {
  return { statut: 'franchise', mode: 'tresorerie', aujourdHui: '2026-12-04', anneesValidees: [], sources: sources([]), ...o }
}

describe('les seuils de l’art. 293 B, I', () => {
  it('2025 à 2027 : 37 500 € et 41 250 € pour les services, 85 000 € et 93 500 € pour l’ensemble', () => {
    // 2027 (TVA-180) : la recodification dans le CIBS, à droit constant (BOI-RES-TVA-000253-20261007, § 3.1).
    for (const annee of [2025, 2026, 2027]) {
      expect(SEUILS_DE_LA_FRANCHISE[annee]).toEqual({ services: { base: 37_500, majore: 41_250 }, ensemble: { base: 85_000, majore: 93_500 } })
    }
    expect(SEUILS_DE_LA_FRANCHISE[2024]).toBeUndefined()
    expect(SEUILS_DE_LA_FRANCHISE[2028]).toBeUndefined()
  })
})

describe('jugerLaFranchise', () => {
  it('ne juge qu’un dossier en franchise, et rien sans lecture', () => {
    expect(jugerLaFranchise(entrees({ statut: 'redevable' }))).toEqual({ etat: 'sans_objet' })
    expect(jugerLaFranchise(entrees({ statut: 'exonere' }))).toEqual({ etat: 'sans_objet' })
    expect(jugerLaFranchise(entrees({ statut: null }))).toEqual({ etat: 'sans_objet' })
    expect(jugerLaFranchise(entrees({ sources: null }))).toEqual({ etat: 'sans_objet' })
  })

  it('se tait sur une lecture partielle', () => {
    const j = jugerLaFranchise(entrees({ sources: { etat: 'illisible', dossierId: 'd1', motif: 'coupée' } }))
    expect(j).toEqual({ etat: 'illisible', motif: 'coupée' })
    expect(nombreDeConstats(j)).toBe(0)
    expect(detailDeLaFranchise(j)).toBeUndefined()
  })

  it('le seuil majoré de l’année en cours : la TVA due à compter du jour qui le passe (art. 293 B, II)', () => {
    const j = jugerLaFranchise(entrees({ sources: sources([['2026-03-10', 20_000], ['2026-09-14', 21_250], ['2026-09-15', 0.01]]) }))
    // 41 250,00 € le 14/09 n'excède pas ; 41 250,01 € le 15/09 excède.
    expect(j).toEqual({ etat: 'jugee', seuils: 'services', debutActivite: SANS_DEBUT, constats: [
      { nature: 'en_cours_d_annee', annee: 2026, date: '2026-09-15', centimes: 4_125_001, seuil: 41_250, jusquAu: '2026-12-04', depuis: 1 },
    ] })
    expect(exerciceDeLaFranchise(j)).toBe(2026)
    expect(detailDeLaFranchise(j)).toMatch(/le 15\/09\/2026/)
    expect(detailDeLaFranchise(j)).toMatch(/art\. 293 B, II du CGI/)
    expect(detailDeLaFranchise(j)).toMatch(/comptent comme des prestations de services/)
  })

  it('le seuil de base de l’année précédente : plus de franchise au 1er janvier (art. 293 B, I)', () => {
    const j = jugerLaFranchise(entrees({ sources: sources([['2025-06-01', 38_000]]) }))
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'annee_precedente', annee: 2026, centimes: 3_800_000, seuil: 37_500 },
    ])
    expect(detailDeLaFranchise(j)).toMatch(/depuis le 1er janvier 2026/)
  })

  it('juge aussi l’année précédente, entière, tant qu’elle n’est pas validée', () => {
    const recettes: [string, number][] = [['2025-05-02', 42_000]]
    const j = jugerLaFranchise(entrees({ sources: sources(recettes) }))
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'en_cours_d_annee', annee: 2025, date: '2025-05-02', centimes: 4_200_000, seuil: 41_250, jusquAu: '2025-12-31', depuis: 4_200_000 },
      { nature: 'annee_precedente', annee: 2026, centimes: 4_200_000, seuil: 37_500 },
    ])
    expect(exerciceDeLaFranchise(j)).toBe(2025)
    // Validée, 2025 ne se dit plus ; ce qu'elle décide pour 2026, si.
    const validee = jugerLaFranchise(entrees({ sources: sources(recettes), anneesValidees: [2025] }))
    expect(validee.etat === 'jugee' && validee.constats.map((c) => c.annee)).toEqual([2026])
  })

  // TVA-181, TVA-182 (BOI-TVA-DECLA-40-10-20-20260701, § 160) : le jour du dépassement, et les recettes encaissées depuis ce jour,
  // inclus, jusqu'à aujourd'hui — au centime, par la même lecture ; ce qui suit aujourd'hui n'y est pas, un remboursement s'en déduit.
  it('dit les recettes encaissées depuis le jour du dépassement, au centime, jusqu’à aujourd’hui', () => {
    const j = jugerLaFranchise(entrees({ sources: sources([
      ['2026-03-10', 20_000], ['2026-09-14', 21_250], ['2026-09-15', 1_500], ['2026-10-02', -200], ['2026-11-20', 2_500.45],
      ['2026-12-05', 999],
    ]) }))
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'en_cours_d_annee', annee: 2026, date: '2026-09-15', centimes: 4_275_000, seuil: 41_250, jusquAu: '2026-12-04', depuis: 380_045 },
    ])
    const detail = detailDeLaFranchise(j) ?? ''
    expect(detail).toMatch(/le 15\/09\/2026 \(42\s750,00\s€\)/u)
    expect(detail).toMatch(/Recettes encaissées du 15\/09\/2026 au 04\/12\/2026 inclus : 3\s800,45\s€ ; celles de prestations rendues avant le 15\/09\/2026 ne sont pas soumises à la TVA \(BOI-TVA-DECLA-40-10-20, § 160\)\./u)
    // Aucun montant de TVA, aucun conseil : ni taux ni « TVA due de ».
    expect(detail).not.toMatch(/20\s?%|TVA due de|régulariser|il faut/u)
    // Une année close : jusqu'au 31 décembre.
    const close = jugerLaFranchise(entrees({ aujourdHui: '2027-02-01', sources: sources([['2026-11-02', 41_300], ['2026-12-30', 10]]) }))
    expect(detailDeLaFranchise(close)).toMatch(/du 02\/11\/2026 au 31\/12\/2026 inclus : 41\s310,00\s€/u)
  })

  it('n’excède pas au seuil exact, ni sous lui', () => {
    expect(nombreDeConstats(jugerLaFranchise(entrees({ sources: sources([['2025-12-31', 37_500], ['2026-11-30', 41_250]]) })))).toBe(0)
  })

  it('l’année en cours ne compte que jusqu’à aujourd’hui', () => {
    const recettes = sources([['2026-01-10', 30_000], ['2026-12-20', 20_000]])
    expect(nombreDeConstats(jugerLaFranchise(entrees({ sources: recettes, aujourdHui: '2026-12-04' })))).toBe(0)
    expect(nombreDeConstats(jugerLaFranchise(entrees({ sources: recettes, aujourdHui: '2026-12-20' })))).toBe(1)
  })

  it('en engagement, les seuils de l’ensemble seuls, et la phrase le dit', () => {
    const recettes = sources([['2026-02-01', 50_000]])
    expect(nombreDeConstats(jugerLaFranchise(entrees({ mode: 'engagement', sources: recettes })))).toBe(0)
    const j = jugerLaFranchise(entrees({ mode: 'engagement', sources: sources([['2026-02-01', 50_000], ['2026-07-03', 43_501]]) }))
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'en_cours_d_annee', annee: 2026, date: '2026-07-03', centimes: 9_350_100, seuil: 93_500, jusquAu: '2026-12-04', depuis: 4_350_100 },
    ])
    expect(detailDeLaFranchise(j)).toMatch(/une part que l’application ne sépare pas/)
  })

  it('une année sans seuils connus ne se juge pas (2028)', () => {
    const j = jugerLaFranchise(entrees({ aujourdHui: '2028-03-01', sources: sources([['2028-01-05', 99_000]]) }))
    // 2027 se juge encore (l'année précédente), 2028 non.
    expect(j.etat === 'jugee' && j.constats).toEqual([])
  })

  it('TVA-180 : en janvier 2027, les recettes de 2026 au-delà de 37 500 € retirent la franchise au 1er janvier 2027', () => {
    // L'exemple du BOFiP (BOI-TVA-DECLA-40-10-10-20260701, § 130), 2026 validée : seule la conséquence pour 2027 se dit.
    const recettes = sources([['2026-05-02', 38_000], ['2027-01-04', 41_250.01]])
    const j = jugerLaFranchise(entrees({ aujourdHui: '2027-01-15', anneesValidees: [2026], sources: recettes }))
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'annee_precedente', annee: 2027, centimes: 3_800_000, seuil: 37_500 },
      { nature: 'en_cours_d_annee', annee: 2027, date: '2027-01-04', centimes: 4_125_001, seuil: 41_250, jusquAu: '2027-01-15', depuis: 4_125_001 },
    ])
    expect(detailDeLaFranchise(j)).toMatch(/depuis le 1er janvier 2027/)
  })
})

// TVA-187 (CGI, art. 293 D, III ; BOI-TVA-DECLA-40-10-10-20260701, § 285 à § 295) : l'année du début d'activité, les seuils
// s'ajustent aux jours d'activité sur 365 ; l'exemple du BOFiP, un début le 12 juin, 203 jours.
describe('l’année du début d’activité (TVA-187)', () => {
  it('prorataDuSeuil : les jours du début au 31 décembre, au plus 365, le seuil au centime inférieur', () => {
    expect(prorataDuSeuil(41_250, 2026, '2026-06-12')).toEqual({ debut: '2026-06-12', jours: 203, seuilCentimes: 2_294_178 })
    expect(prorataDuSeuil(93_500, 2026, '2026-06-12')?.seuilCentimes).toBe(5_200_136) // 52 001 € au BOFiP (52 001,369…)
    expect(prorataDuSeuil(37_500, 2025, '2025-06-12')?.seuilCentimes).toBe(2_085_616) // 20 856 € au BOFiP
    expect(prorataDuSeuil(85_000, 2025, '2025-06-12')?.seuilCentimes).toBe(4_727_397) // 47 274 € au BOFiP
    expect(prorataDuSeuil(41_250, 2026, '2026-12-31')?.jours).toBe(1)
    // Une année bissextile commencée le 2 janvier : 365 jours, jamais plus.
    expect(prorataDuSeuil(41_250, 2028, '2028-01-02')?.jours).toBe(365)
    expect(prorataDuSeuil(41_250, 2028, '2028-01-01')).toBeNull()
    expect(prorataDuSeuil(41_250, 2026, '2025-06-12')).toBeNull()
    expect(prorataDuSeuil(41_250, 2026, null)).toBeNull()
  })

  it('l’année de création : le seuil majoré ajusté juge le jour du dépassement (§ 290)', () => {
    const debut: DebutDeLaFranchise = { etat: 'lu', date: '2026-06-12' }
    const sous = jugerLaFranchise(entrees({ sources: sources([['2026-07-01', 22_941.78]], debut) }))
    expect(nombreDeConstats(sous)).toBe(0)
    const j = jugerLaFranchise(entrees({ sources: sources([['2026-07-01', 22_941.78], ['2026-10-05', 0.01]], debut) }))
    expect(j.etat === 'jugee' && j.constats).toEqual([{
      nature: 'en_cours_d_annee', annee: 2026, date: '2026-10-05', centimes: 2_294_179, seuil: 41_250, jusquAu: '2026-12-04', depuis: 1,
      prorata: { debut: '2026-06-12', jours: 203, seuilCentimes: 2_294_178 },
    }])
    const detail = detailDeLaFranchise(j) ?? ''
    expect(detail).toMatch(/22\s941,78\s€ \(41\s250,00\s€ ajusté aux 203 jours d’activité depuis le début du 12\/06\/2026, art\. 293 D, III du CGI\)/u)
    expect(detail).toContain(RESERVE_DU_PRORATA)
    expect(detail).not.toContain(RESERVE_SANS_DEBUT)
    // Sans le début, le seuil entier : rien ne se dit à 22 941,79 €.
    expect(nombreDeConstats(jugerLaFranchise(entrees({ sources: sources([['2026-07-01', 22_941.79]]) })))).toBe(0)
  })

  it('l’année suivante : le seuil de base ajusté juge l’année de création, le seuil majoré redevenu entier (§ 295)', () => {
    const debut: DebutDeLaFranchise = { etat: 'lu', date: '2025-06-12' }
    const j = jugerLaFranchise(entrees({ anneesValidees: [2025], sources: sources([['2025-09-01', 20_856.17], ['2026-03-01', 41_000]], debut) }))
    expect(j.etat === 'jugee' && j.constats).toEqual([{
      nature: 'annee_precedente', annee: 2026, centimes: 2_085_617, seuil: 37_500,
      prorata: { debut: '2025-06-12', jours: 203, seuilCentimes: 2_085_616 },
    }])
    expect(detailDeLaFranchise(j)).toMatch(/depuis le 1er janvier 2026/)
    // Au seuil ajusté exact, rien ; et 2026 ne s'ajuste pas : 41 000 € restent sous 41 250 €.
    expect(nombreDeConstats(jugerLaFranchise(entrees({ anneesValidees: [2025],
      sources: sources([['2025-09-01', 20_856.16], ['2026-03-01', 41_000]], debut) })))).toBe(0)
  })

  it('un début au 1er janvier ne s’ajuste pas ; non saisi ou illisible, la phrase le dit', () => {
    const recettes: [string, number][] = [['2026-07-01', 41_250.01]]
    const auPremier = jugerLaFranchise(entrees({ sources: sources(recettes, { etat: 'lu', date: '2026-01-01' }) }))
    expect(auPremier.etat === 'jugee' && auPremier.constats[0]).toEqual(
      { nature: 'en_cours_d_annee', annee: 2026, date: '2026-07-01', centimes: 4_125_001, seuil: 41_250, jusquAu: '2026-12-04', depuis: 4_125_001 })
    expect(detailDeLaFranchise(auPremier)).not.toMatch(/Début d’activité|saisonnière/)
    expect(detailDeLaFranchise(jugerLaFranchise(entrees({ sources: sources(recettes) })))).toContain(RESERVE_SANS_DEBUT)
    const illisible = jugerLaFranchise(entrees({ sources: sources(recettes, { etat: 'illisible', motif: 'coupée' }) }))
    expect(nombreDeConstats(illisible)).toBe(1)
    expect(detailDeLaFranchise(illisible)).toMatch(/Début d’activité illisible \(coupée\)/)
  })

  it('debutLu : la lecture du même dossier, lue, sinon illisible', () => {
    expect(debutLu('d1', { dossierId: 'd1', etat: 'lus', debutActivite: '2026-06-12', parExercice: new Map() }))
      .toEqual({ etat: 'lu', date: '2026-06-12' })
    expect(debutLu('d1', { dossierId: 'd1', etat: 'lus', debutActivite: null, parExercice: new Map() })).toEqual(SANS_DEBUT)
    expect(debutLu('d1', { dossierId: 'd2', etat: 'lus', debutActivite: '2026-06-12', parExercice: new Map() }).etat).toBe('illisible')
    expect(debutLu('d1', { dossierId: 'd1', etat: 'absents' }).etat).toBe('illisible')
    expect(debutLu('d1', { dossierId: 'd1', etat: 'incomplets', motif: 'coupée' })).toEqual({ etat: 'illisible', motif: 'coupée' })
  })
})

describe('premierJourAuDela', () => {
  it('trouve le premier jour, même dans un mois dont la fin repasse sous le seuil d’un autre mois', () => {
    const ca = sources([['2026-04-30', 100], ['2026-05-01', -50], ['2026-06-17', 10]])
    if (ca.etat !== 'lues') throw new Error('essai')
    expect(premierJourAuDela(ca.chiffreDAffaires, 2026, '2026-12-31', 9_000)).toEqual({ date: '2026-04-30', centimes: 10_000 })
    expect(premierJourAuDela(ca.chiffreDAffaires, 2026, '2026-04-29', 9_000)).toBeNull()
    expect(premierJourAuDela(ca.chiffreDAffaires, 2026, '2026-12-31', 10_000)).toBeNull()
  })
})

describe('les soins remboursés retirés du cumul (TVA-186, en partie)', () => {
  // Le cumul `chiffreDAffaires` est déjà hors des soins (lib/soinsRemboursesDeLaFranchise.ts) ; `soinsRembourses` dit ce qui en
  // est retiré, sur la période même que le constat compte.
  function avecSoins(recettes: readonly [string, number][], soins: readonly [string, number][]): SourcesDeLaFranchise {
    const base = sources(recettes)
    if (base.etat !== 'lues') throw new Error('essai')
    const somme = (l: readonly [string, number][], debut: string, fin: string) =>
      Math.round(l.filter(([d]) => d >= debut && d <= fin).reduce((s, [, m]) => s + m, 0) * 100)
    return { ...base, soinsRembourses: (debut, fin) => somme(soins, debut, fin) }
  }

  it('le constat de l’année en cours dit les soins retirés jusqu’au jour du dépassement, pas au-delà', () => {
    const j = jugerLaFranchise(entrees({
      sources: avecSoins([['2026-03-01', 41_250.01]], [['2026-02-01', 12_000], ['2026-03-01', 3_000.5], ['2026-10-01', 999]]),
    }))
    expect(j.etat === 'jugee' && j.constats).toEqual([{
      nature: 'en_cours_d_annee', annee: 2026, date: '2026-03-01', centimes: 4_125_001, seuil: 41_250, jusquAu: '2026-12-04',
      depuis: 4_125_001, soinsRetires: 1_500_050,
    }])
    const detail = detailDeLaFranchise(j) ?? ''
    expect(detail).toContain(`hors des crédits du relevé associés à des paiements de l’assurance maladie (${formatMoney(15_000.5)})`)
    expect(detail).toMatch(/art\. 261, 4, 1° du CGI/)
    expect(detail).toMatch(/§ 230/)
    expect(detail).toMatch(/les autres soins y restent comptés/)
  })

  it('le constat de l’année précédente dit les soins retirés de l’année entière', () => {
    const j = jugerLaFranchise(entrees({ sources: avecSoins([['2025-06-01', 37_500.01]], [['2025-12-31', 1]]) }))
    expect(j.etat === 'jugee' && j.constats[0]).toEqual(
      { nature: 'annee_precedente', annee: 2026, centimes: 3_750_001, seuil: 37_500, soinsRetires: 100 })
  })

  it('rien de retiré : aucun mot, et le constat d’hier à l’identique', () => {
    const j = jugerLaFranchise(entrees({ sources: avecSoins([['2026-03-01', 41_250.01]], [['2026-10-01', 50]]) }))
    expect(j.etat === 'jugee' && j.constats[0]).not.toHaveProperty('soinsRetires')
    expect(detailDeLaFranchise(j)).not.toMatch(/assurance maladie/)
  })
})

describe('Filet du 01/01/2027 — un dépassement le jour même, quand aujourd’hui est le 1er du mois (CGI, art. 293 B, I)', () => {
  it('premierJourAuDela voit le dépassement du 1er octobre jugé le 1er octobre', () => {
    // 41 000 € le 10 mars, 500 € le 1er octobre : 41 500 € au-delà de 41 250 € ce jour-là.
    const ca = sources([['2026-03-10', 41_000], ['2026-10-01', 500]])
    if (ca.etat !== 'lues') throw new Error('essai')
    expect(premierJourAuDela(ca.chiffreDAffaires, 2026, '2026-10-01', 4_125_000)).toEqual({ date: '2026-10-01', centimes: 4_150_000 })
  })

  it('jugerLaFranchise le dit le jour même, au 1er octobre comme au 1er janvier', () => {
    const octobre = jugerLaFranchise(entrees({ aujourdHui: '2026-10-01', sources: sources([['2026-03-10', 41_000], ['2026-10-01', 500]]) }))
    expect(octobre.etat === 'jugee' && octobre.constats).toEqual([
      { nature: 'en_cours_d_annee', annee: 2026, date: '2026-10-01', centimes: 4_150_000, seuil: 41_250, jusquAu: '2026-10-01', depuis: 50_000 },
    ])
    const janvier = jugerLaFranchise(entrees({
      aujourdHui: '2027-01-01', anneesValidees: [2026], sources: sources([['2026-05-02', 30_000], ['2027-01-01', 41_250.01]]),
    }))
    expect(janvier.etat === 'jugee' && janvier.constats).toEqual([
      { nature: 'en_cours_d_annee', annee: 2027, date: '2027-01-01', centimes: 4_125_001, seuil: 41_250, jusquAu: '2027-01-01', depuis: 4_125_001 },
    ])
  })
})
