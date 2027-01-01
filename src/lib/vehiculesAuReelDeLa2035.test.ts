import { describe, expect, it } from 'vitest'
import { calculerDeclaration2035, POSTE_AMORTISSEMENTS } from './declaration2035'
import { valeursDesCases } from './cases2035'
import { AUCUNE_SAISIE_2035, type Saisie2035 } from './saisies2035'
import { cotisationsComptees } from './cotisationRapprochee'
import { paiementsDesPieces } from './rattachement'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { SORTIES_ABSENTES, type SortiesDuRegistre } from './sortieDImmobilisation'
import { PARTS_PERSONNELLES_ABSENTES } from './partsPersonnellesDesMoteurs'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import { REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL, VEHICULES_AU_REEL_PREVUS } from './vehiculesAuReelEnBase'
import {
  MOTS_DES_VEHICULES_AU_REEL, reintegrationDeCC, reintegrationsDesVehiculesPourLa2035, VEHICULES_AU_REEL_ABSENTS, type VehiculesAuReel,
} from './vehiculesAuReelDeLa2035'
import type { VehiculeAuReelEnBase } from './vehiculesAuReelVue'
import type { Immobilisation, VehiculeDossier } from './types'

// LE VÉHICULE AUX FRAIS RÉELS DANS LA 2035 (conception 65, § 5) : CC reçoit la fraction de la dotation au-delà du plafond de
// l'art. 39, 4, la part personnelle de la fraction admise et la part non déductible d'un loyer ; CH garde la dotation entière ;
// absents, la 2035 d'hier.

const bien = (o: Partial<Immobilisation> = {}): Immobilisation => ({
  id: 'b1', dossier_id: 'd1', piece_id: null, nature_id: null, libelle: 'Berline', valeur: 26000, date_acquisition: '2024-01-01',
  date_mise_en_service: null, duree_annees: 5, created_at: '2024-01-02T10:00:00Z', ...o,
})

// Une voiture particulière WLTP de 120 g, acquise en 2024 : le plafond de 18 300 € (CGI art. 39, 4, 1°, a ; notice 2035, renvoi 17).
const auReel = (o: Partial<VehiculeAuReelEnBase> = {}): VehiculeAuReelEnBase => ({
  id: 'v1', dossier_id: 'd1', annee: 2024, immobilisation_id: 'b1', libelle: null, genre: 'voiture_particuliere', norme_co2: 'wltp',
  co2: 120, premiere_mise_en_circulation: '2023-11-15', part_pro_numerateur: 3, part_pro_denominateur: 4, loyer_non_deductible: null, loyers_de_l_annee: null,
  location_debut: null, location_fin: null, modifiee_le: '2024-01-02T10:00:00Z', ...o,
})

const location = (o: Partial<VehiculeAuReelEnBase> = {}): VehiculeAuReelEnBase => auReel({
  id: 'l1', immobilisation_id: null, libelle: 'LLD 308', part_pro_numerateur: 1, part_pro_denominateur: 1, loyer_non_deductible: 2340, loyers_de_l_annee: null,
  location_debut: '2024-06-01', location_fin: null, ...o,
})

const bareme = (o: Partial<VehiculeDossier> = {}): VehiculeDossier => ({
  id: 'k', dossier_id: 'd1', annee: 2024, modele: 'Clio', type: 'voiture', puissance_fiscale: 6, bareme: 'bnc',
  motorisation: 'thermique', carburant: 'diesel', km_professionnel: 4000, inscrit_immobilisations: false,
  amortissements_a_reintegrer: null, created_at: '2024-01-05T10:00:00Z', updated_at: '2024-01-05T10:00:00Z', ...o,
})

const sortie = (o: Partial<SortieEnBase> = {}): SortieEnBase => ({
  id: 's1', dossier_id: 'd1', immobilisation_id: 'b1', nature: 'cession', date_sortie: '2025-06-01', prix: 15000,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
  modifiee_le: '2025-06-02T10:00:00Z', ...o,
})

const lus = (...vehicules: VehiculeAuReelEnBase[]): VehiculesAuReel => ({ etat: 'lus', vehicules })

const declarer = (
  vehiculesAuReel: VehiculesAuReel, o: { biens?: Immobilisation[]; cadre7?: VehiculeDossier[]; annee?: number; sorties?: SortiesDuRegistre } = {},
) => calculerDeclaration2035(
  o.annee ?? 2024, [], [], o.biens ?? [bien()], cotisationsComptees([], [], 'tresorerie'), o.cadre7 ?? [], false,
  paiementsDesPieces([], [], [], []), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE,
  ECRITURES_LIBRES_ABSENTES, o.sorties ?? SORTIES_ABSENTES, vehiculesAuReel,
)

const SAISIE_CC: Saisie2035 = { code: 'CC', centimes: 10_000, noteAnnexe: 'Quote-part personnelle du loyer du domicile' }

describe('véhicules absents (l’état du drapeau baissé, que la 2035 reçoit encore en paramètre) : la 2035 d’hier', () => {
  it('le drapeau de la préparée 28 est levé (VEHPLAF7-migration (A), 08/12/2026) : les appelants lisent la table', () => {
    expect(VEHICULES_AU_REEL_PREVUS).toBe(true)
  })

  it('le paramètre est obligatoire : un appel qui l’omet ne compile pas', () => {
    // `tsc -b` vérifie la directive : le jour où le paramètre prendrait un défaut, elle serait sans emploi, et refusée.
    const omis = () =>
      // @ts-expect-error — la 2035 sans ses véhicules aux frais réels
      calculerDeclaration2035(2024, [], [], [], [], [], false, new Map(), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES)
    expect(typeof omis).toBe('function')
  })

  it('les deux formes de PARTND : les véhicules en dernier, dix-huit arguments avec la part, dix-sept sans ; la forme d’avant lève', () => {
    const avecLaPart = calculerDeclaration2035(
      2024, [], [], [bien()], cotisationsComptees([], [], 'tresorerie'), [], false, paiementsDesPieces([], [], [], []), [], [],
      PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES,
      PARTS_PERSONNELLES_ABSENTES, SORTIES_ABSENTES, lus(auReel()),
    )
    expect(avecLaPart).toEqual(declarer(lus(auReel())))
    expect(avecLaPart.reintegrationsDesVehicules?.centimes).toBe(245_500)
    // Forcée, la forme d'avant ce lot (les sorties en dernier) ne passe pas pour « véhicules absents » : elle lève.
    const forcee = calculerDeclaration2035 as unknown as (...a: unknown[]) => unknown
    expect(() => forcee(2024, [], [], [], [], [], false, new Map(), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' },
      CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES)).toThrow(/véhicules aux frais réels manquent/)
  })

  it('absents : aucune clé de plus, et la sérialisation de la 2035 et de ses cases est celle de « lus, aucun »', () => {
    const absents = declarer(VEHICULES_AU_REEL_ABSENTS)
    expect('reintegrationsDesVehicules' in absents).toBe(false)
    const aucun = declarer(lus())
    const { reintegrationsDesVehicules, ...reste } = aucun
    expect(reintegrationsDesVehicules).toEqual({ annee: 2024, vehicules: [], centimes: 0, refus: [], aSaisir: [] })
    // À l'octet : la même chaîne, la clé neuve retirée.
    expect(JSON.stringify(absents)).toBe(JSON.stringify(reste))
    const casesAbsents = valeursDesCases(absents, [SAISIE_CC])
    const casesAucun = valeursDesCases(aucun, [SAISIE_CC])
    expect(JSON.stringify([...casesAbsents.valeurs])).toBe(JSON.stringify([...casesAucun.valeurs]))
    expect(casesAbsents.valeurs.get('CC')).toBe(100)
    expect(casesAbsents.valeurs.get('CH')).toBe(5200)
  })

  it('absents, un véhicule au-delà du plafond au registre : CC ne reçoit rien (la 2035 d’hier)', () => {
    const { valeurs } = valeursDesCases(declarer(VEHICULES_AU_REEL_ABSENTS), AUCUNE_SAISIE_2035)
    expect(valeurs.get('CC')).toBe(0)
  })
})

describe('un bien du registre : le plafond d’abord, puis la part personnelle (H2), CH entière', () => {
  it('26 000 € plafonnés à 18 300 €, usage professionnel aux trois quarts : 1 540 € hors du plafond, 915 € personnels', () => {
    const d = declarer(lus(auReel()))
    // 5 200 € de dotation ; 5 200 × 7 700 / 26 000 = 1 540 hors du plafond ; 3 660 admis, dont un quart personnel : 915.
    expect(d.reintegrationsDesVehicules).toEqual({
      annee: 2024, centimes: 245_500, refus: [], aSaisir: [],
      vehicules: [{
        vehiculeId: 'v1', libelle: 'Berline', sorte: 'bien', dotationHorsPlafond: 154_000, dotationPartPersonnelle: 91_500,
        loyerNonDeductible: 0, loyerPartPersonnelle: 0, total: 245_500,
      }],
    })
    const { valeurs } = valeursDesCases(d, [SAISIE_CC])
    expect(valeurs.get('CH')).toBe(5200)
    // AJOUTÉE à la saisie du cabinet (VEH2035-Q3) : 100 + 2 455.
    expect(valeurs.get('CC')).toBe(2555)
    expect(valeurs.get('CE')).toBe(2555)
    expect(valeurs.get('CN')).toBe(5200)
    expect(valeurs.get('CR')).toBe(2645)
  })

  it('l’année suivante, la même règle sur le cumul ; une ligne d’une autre année ne compte pas', () => {
    const d = declarer(lus(auReel(), auReel({ id: 'v2', annee: 2025, part_pro_numerateur: 1, part_pro_denominateur: 1 })), { annee: 2025 })
    expect(d.reintegrationsDesVehicules?.vehicules).toEqual([{
      vehiculeId: 'v2', libelle: 'Berline', sorte: 'bien', dotationHorsPlafond: 154_000, dotationPartPersonnelle: 0,
      loyerNonDeductible: 0, loyerPartPersonnelle: 0, total: 154_000,
    }])
  })

  it('hors du plafond (un utilitaire) : rien hors du plafond, la part personnelle seule', () => {
    const d = declarer(lus(auReel({ genre: 'hors_du_plafond', norme_co2: null, co2: null, part_pro_numerateur: 1, part_pro_denominateur: 2 })))
    expect(d.reintegrationsDesVehicules?.vehicules[0]).toMatchObject({ dotationHorsPlafond: 0, dotationPartPersonnelle: 260_000, total: 260_000 })
  })

  it('l’année de sa sortie : la dotation arrêtée à la veille, que le partage retrouve au centime', () => {
    const sorties: SortiesDuRegistre = { etat: 'lues', sorties: [sortie()] }
    const d = declarer(lus(auReel({ annee: 2025, part_pro_numerateur: 1, part_pro_denominateur: 1 })), { annee: 2025, sorties })
    const r = d.reintegrationsDesVehicules!
    expect(r.refus).toEqual([])
    // 150 jours de 5 200 € : 2 166,67 ; hors du plafond, sa fraction de 7 700 / 26 000.
    expect(d.depenses.find((l) => l.poste === POSTE_AMORTISSEMENTS)?.montant).toBe(2166.67)
    // Sur le cumul : 7 366,67 dont 5 185,00 admis au 31/05, 5 200 dont 3 660 admis au 31/12 d'avant ; 2 181,67 − 1 540 = 641,67.
    expect(r.vehicules[0]).toMatchObject({ dotationHorsPlafond: 64_167, dotationPartPersonnelle: 0, total: 64_167 })
  })
})

describe('un véhicule loué : la part non déductible communiquée, au prorata des mois commencés', () => {
  it('BOI-BIC-AMT-20-40-50, § 300 : 2 340 € par an, une location prise le 1er juin, 1 365 €', () => {
    const d = declarer(lus(location()), { biens: [] })
    expect(d.reintegrationsDesVehicules?.vehicules).toEqual([{
      vehiculeId: 'l1', libelle: 'LLD 308', sorte: 'location', dotationHorsPlafond: 0, dotationPartPersonnelle: 0,
      loyerNonDeductible: 136_500, loyerPartPersonnelle: 0, total: 136_500,
    }])
    expect(valeursDesCases(d, AUCUNE_SAISIE_2035).valeurs.get('CC')).toBe(1365)
  })

  it('la part non dite est « à saisir », et CC se tait', () => {
    const d = declarer(lus(location({ loyer_non_deductible: null })), { biens: [] })
    expect(d.reintegrationsDesVehicules?.aSaisir).toEqual([{ vehiculeId: 'l1', libelle: 'LLD 308', quoi: 'loyer_non_deductible' }])
    expect(valeursDesCases(d, AUCUNE_SAISIE_2035).valeurs.get('CC')).toBe(0)
    // Et le bien du registre à côté ne passe pas seul en CC : un report partiel serait plausible et faux (VEH2035-Q2).
    const avecBien = declarer(lus(auReel(), location({ loyer_non_deductible: null })))
    expect(avecBien.reintegrationsDesVehicules?.centimes).toBe(245_500)
    expect(valeursDesCases(avecBien, AUCUNE_SAISIE_2035).valeurs.get('CC')).toBe(0)
  })

  it('un usage personnel : les loyers de l’année, que la table ne tient pas, sont « à saisir » (VEH2035-Q1)', () => {
    const d = declarer(lus(location({ part_pro_numerateur: 4, part_pro_denominateur: 5 })), { biens: [] })
    expect(d.reintegrationsDesVehicules?.aSaisir).toEqual([{ vehiculeId: 'l1', libelle: 'LLD 308', quoi: 'loyers_de_l_annee' }])
    expect(reintegrationDeCC(d.reintegrationsDesVehicules)).toBe(0)
  })

  it('hors du plafond, rien n’est attendu du bailleur', () => {
    const d = declarer(lus(location({ genre: 'hors_du_plafond', norme_co2: null, co2: null, loyer_non_deductible: null })), { biens: [] })
    expect(d.reintegrationsDesVehicules).toMatchObject({ centimes: 0, refus: [], aSaisir: [] })
  })
})

describe('ce qui se refuse, et tait CC entière (VEH2035-Q2)', () => {
  it('une année au barème : aucun véhicule au réel, sous les mots de la garde', () => {
    const r = reintegrationsDesVehiculesPourLa2035(2024, [auReel(), location()], [bien()], [bareme()], SORTIES_ABSENTES)
    expect(r.refus.map((x) => x.refus)).toEqual([
      REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL.anneeAuBareme, REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL.anneeAuBareme,
    ])
    // Une ligne du cadre 7 sans kilomètres, ou d'une autre année, ne retient pas le barème.
    expect(reintegrationsDesVehiculesPourLa2035(2024, [auReel()], [bien()], [bareme({ km_professionnel: 0 }), bareme({ annee: 2023 })], SORTIES_ABSENTES).refus).toEqual([])
  })

  it('un véhicule acquis avant 2017 refusé : la location à côté ne passe pas seule en CC', () => {
    const d = declarer(lus(auReel(), location()), { biens: [bien({ date_acquisition: '2016-05-01' })] })
    const r = d.reintegrationsDesVehicules!
    expect(r.refus).toHaveLength(1)
    expect(r.refus[0].refus).toMatch(/avant 2017/)
    expect(r.centimes).toBe(136_500)
    expect(valeursDesCases(d, AUCUNE_SAISIE_2035).valeurs.get('CC')).toBe(0)
  })

  it('un bien qui n’est plus au registre', () => {
    const r = reintegrationsDesVehiculesPourLa2035(2024, [auReel()], [], [], SORTIES_ABSENTES)
    expect(r.refus).toEqual([{ vehiculeId: 'v1', libelle: '—', refus: MOTS_DES_VEHICULES_AU_REEL.bienAbsent }])
  })

  it('un bien sorti avant l’année n’a plus de dotation : refusé sous les mots du module', () => {
    const sorties: SortiesDuRegistre = { etat: 'lues', sorties: [sortie({ date_sortie: '2023-06-01' })] }
    const r = reintegrationsDesVehiculesPourLa2035(2024, [auReel()], [bien({ date_acquisition: '2021-01-01' })], [], sorties)
    expect(r.refus).toHaveLength(1)
    expect(r.refus[0].refus).toMatch(/sorti avant cette année/)
  })
})

describe('VEHLOC-Q1 (B) : la part personnelle des loyers d’un véhicule loué en usage mixte', () => {
  const loue = (o: Partial<VehiculeAuReelEnBase> = {}) => location({
    annee: 2024, location_debut: '2024-01-01', location_fin: null, genre: 'voiture_particuliere', loyer_non_deductible: 1200,
    loyers_de_l_annee: 6000, part_pro_numerateur: 70, part_pro_denominateur: 100, ...o,
  })

  it('se tire des loyers TTC moins la part non déductible : 6 000 €, 1 200 €, 70 % → 1 440 €, CC reçoit 2 640 €', () => {
    const r = reintegrationsDesVehiculesPourLa2035(2024, [loue()], [], [], SORTIES_ABSENTES)
    expect(r.refus).toEqual([])
    expect(r.aSaisir).toEqual([])
    expect(r.vehicules).toEqual([{
      vehiculeId: 'l1', libelle: 'LLD 308', sorte: 'location', dotationHorsPlafond: 0, dotationPartPersonnelle: 0,
      loyerNonDeductible: 120_000, loyerPartPersonnelle: 144_000, total: 264_000,
    }])
    expect(reintegrationDeCC(r)).toBe(264_000)
  })

  it('hors du plafond, la part personnelle porte sur les loyers entiers', () => {
    const r = reintegrationsDesVehiculesPourLa2035(2024, [loue({ genre: 'hors_du_plafond', norme_co2: null, co2: null, loyer_non_deductible: null })], [], [], SORTIES_ABSENTES)
    expect(r.vehicules[0]).toMatchObject({ loyerNonDeductible: 0, loyerPartPersonnelle: 180_000, total: 180_000 })
  })

  it('un usage entièrement professionnel ne lit pas les loyers ; des loyers non dits sous un usage mixte sont « à saisir »', () => {
    const plein = reintegrationsDesVehiculesPourLa2035(2024, [loue({ part_pro_numerateur: 1, part_pro_denominateur: 1, loyers_de_l_annee: null })], [], [], SORTIES_ABSENTES)
    expect(plein.vehicules[0]).toMatchObject({ loyerNonDeductible: 120_000, loyerPartPersonnelle: 0, total: 120_000 })
    const mixte = reintegrationsDesVehiculesPourLa2035(2024, [loue({ loyers_de_l_annee: null })], [], [], SORTIES_ABSENTES)
    expect(mixte.aSaisir).toEqual([{ vehiculeId: 'l1', libelle: 'LLD 308', quoi: 'loyers_de_l_annee' }])
    expect(reintegrationDeCC(mixte)).toBe(0)
  })

  it('une part non déductible qui passe les loyers de l’année se refuse, et CC ne reçoit rien', () => {
    const r = reintegrationsDesVehiculesPourLa2035(2024, [loue({ loyers_de_l_annee: 1000 })], [], [], SORTIES_ABSENTES)
    expect(r.refus).toEqual([{ vehiculeId: 'l1', libelle: 'LLD 308', refus: 'La part non déductible passe les loyers de l’année : relire le contrat.' }])
    expect(reintegrationDeCC(r)).toBe(0)
  })
})

describe('Filet du 01/01/2027 — une location qui finit une année suivante (BOI-BNC-BASE-40-60-40-20, § 210)', () => {
  it('LLD du 01/09/2025 au 31/08/2027, 2 340 € par an (BOI-BIC-AMT-20-40-50, § 300) : 12 mois en 2026, CC reçoit 2 340 €', () => {
    const l = location({ annee: 2026, location_debut: '2025-09-01', location_fin: '2027-08-31' })
    const d = declarer(lus(l), { biens: [], annee: 2026 })
    expect(d.reintegrationsDesVehicules?.vehicules).toEqual([{
      vehiculeId: 'l1', libelle: 'LLD 308', sorte: 'location', dotationHorsPlafond: 0, dotationPartPersonnelle: 0,
      loyerNonDeductible: 234_000, loyerPartPersonnelle: 0, total: 234_000,
    }])
    expect(valeursDesCases(d, AUCUNE_SAISIE_2035).valeurs.get('CC')).toBe(2340)
  })
})

describe('Filet du 01/01/2027 — les euros de la base passés en centimes s’arrondissent, jamais se tronquent', () => {
  // 19,99 × 100 vaut 1 998,999… en double : l'arrondi rend 1 999 centimes, la troncature 1 998.
  it('un loyer non déductible de 19,99 € sur toute l’année : 1 999 centimes en CC', () => {
    const r = reintegrationsDesVehiculesPourLa2035(2024, [location({
      annee: 2024, location_debut: '2024-01-01', location_fin: null, genre: 'voiture_particuliere', loyer_non_deductible: 19.99,
      part_pro_numerateur: 1, part_pro_denominateur: 1,
    })], [], [], SORTIES_ABSENTES)
    expect(r.refus).toEqual([])
    expect(r.vehicules[0]?.loyerNonDeductible).toBe(1999)
    expect(reintegrationDeCC(r)).toBe(1999)
  })

  it('un bien dont la dotation de CH vaut 19,99 € (99,95 € sur cinq ans) : le partage la retrouve, rien n’est refusé', () => {
    const r = reintegrationsDesVehiculesPourLa2035(2024, [auReel({ genre: 'hors_du_plafond', norme_co2: null, co2: null })],
      [bien({ valeur: 99.95, duree_annees: 5, date_acquisition: '2024-01-01' })], [], SORTIES_ABSENTES)
    expect(r.refus).toEqual([])
    expect(r.refus.map((x) => x.refus)).not.toContain(MOTS_DES_VEHICULES_AU_REEL.dotationNonRetrouvee)
    expect(r.vehicules).toHaveLength(1)
  })
})
