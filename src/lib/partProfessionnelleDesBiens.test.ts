import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { calculerDeclaration2035 } from './declaration2035'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { cotisationsComptees } from './cotisationRapprochee'
import { paiementsDesPieces } from './rattachement'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { valeursDesCases } from './cases2035'
import { PARTS_PERSONNELLES_ABSENTES } from './partsPersonnellesDesMoteurs'
import { DENOMINATEUR_MAXIMUM } from './plafondDuVehicule'
import {
  deduitsAnneeParAnnee, partsDesAnneesDuBien, plusEtMoinsValuesPourLa2035, REFUS_D_UNE_PART_DE_L_ANNEE, REFUS_DE_DEUX_PARTS_D_UNE_ANNEE,
  SORTIES_ABSENTES, sortieDUnBien, sortieDUnBienAvecSesParts, type SortieAJuger, type SortiesDuRegistre,
} from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import { VEHICULES_AU_REEL_ABSENTS, type VehiculesAuReel } from './vehiculesAuReelDeLa2035'
import type { VehiculeAuReelEnBase } from './vehiculesAuReelVue'
import type { Immobilisation } from './types'
import {
  CONTRAINTES_DES_PARTS_PROFESSIONNELLES, MOTS_DES_PARTS_PROFESSIONNELLES, PART_PROFESSIONNELLE_DES_BIENS_PREVUE,
  partageDeLaDotation, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES, REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES,
  reintegrationDesBiensMixtesDeCC, reintegrationsDesBiensMixtesPourLa2035, TABLES_DES_PARTS_PROFESSIONNELLES,
  type PartProfessionnelleEnBase, type PartsProfessionnellesDesBiens,
} from './partProfessionnelleDesBiens'

// LA PART PROFESSIONNELLE D'UN BIEN DU REGISTRE À USAGE MIXTE (conception 71 ; MIXTE-Q1 (A)) : le drapeau, la pureté du module, ses
// mots confrontés à la préparée 65 et à son essai, le partage d'une dotation (R2), la 2035 et la sortie d'un bien (R3, R6) — le
// défaut que bienMixteDuRegistre.test.ts établit, redressé quand les parts sont lues, et la 2035 d'hier à l'octet quand elles sont
// absentes (le drapeau baissé). Ce que la base fait de la garde, l'essai le joue : supabase/essais/partProfessionnelleDesBiens.sql.
const RACINE = process.cwd()
const NOM = 'part_professionnelle_des_biens'
const trouver = (nom: string) => ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const LA_MIGRATION = trouver(NOM)
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261220100100_retour_${NOM}.sql`), 'utf8')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/partProfessionnelleDesBiens.ts'), 'utf8')
// L'essai écrit deux refus en deux morceaux (`'…' || '…'`) : recollés, ils se cherchent d'un tenant.
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/partProfessionnelleDesBiens.sql'), 'utf8').replace(/'\s*\|\|\s*'/g, '')
/** Un texte de l'application tel qu'une chaîne SQL l'écrit : l'apostrophe droite doublée. */
const enSql = (texte: string) => texte.replace(/'/g, "''")
const TABLE = MIGRATION.slice(MIGRATION.search(/create table public\.parts_professionnelles_des_biens \(/i),
  MIGRATION.search(/create index parts_professionnelles_des_biens_dossier/i))

describe('la part professionnelle des biens, en base : le drapeau et le module', () => {
  it('baissé tant que la préparée 65 n’est pas dans l’export ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toEqual([`supabase/preparees/20261220100000_${NOM}.sql`])
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(f))
    expect(PART_PROFESSIONNELLE_DES_BIENS_PREVUE).toBe(exportee)
    expect(PART_PROFESSIONNELLE_DES_BIENS_PREVUE).toBe(false)
    expect(RETOUR).toMatch(/drop table public\.parts_professionnelles_des_biens;/i)
    expect(RETOUR).toMatch(/drop function public\.garder_parts_professionnelles_des_biens\(\);/i)
    expect(RETOUR).toMatch(/drop function public\.garder_vehicules_au_reel_hors_des_parts_des_biens\(\);/i)
    expect(RETOUR).toMatch(/drop trigger sorties_d_immobilisations_hors_des_parts_des_biens on public\.sorties_d_immobilisations;/i)
    expect(RETOUR).toMatch(/drop function public\.garder_sorties_d_immobilisations_hors_des_parts_des_biens\(\);/i)
    expect(existsSync(resolve(RACINE, 'supabase/essais/partProfessionnelleDesBiens.sql'))).toBe(true)
    expect(TABLES_DES_PARTS_PROFESSIONNELLES).toEqual(['parts_professionnelles_des_biens'])
  })

  it('le module ne sort nulle part : ni la base, ni le réseau, ni l’horloge', () => {
    const code = MODULE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    expect(code).not.toMatch(/supabase|\bfetch\s*\(|\bconsole\s*\.|\bDate\b|localStorage|\bimport\s*\(/)
    // Ses seuls imports : les modules de calcul du registre, de la sortie et du véhicule.
    expect([...code.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort())
      .toEqual(['./amortissements', './plafondDuVehicule', './sortieDImmobilisation', './vehiculesAuReelDeLa2035'])
  })
})

describe('la part professionnelle des biens, en base : les mots des gardes', () => {
  const debut = MIGRATION.search(/create function public\.garder_parts_professionnelles_des_biens\(\)/i)
  const garde = MIGRATION.slice(debut, MIGRATION.search(/create trigger parts_professionnelles_des_biens_garde/i))
  const inverse = MIGRATION.slice(MIGRATION.search(/create function public\.garder_vehicules_au_reel_hors_des_parts_des_biens\(\)/i),
    MIGRATION.search(/create trigger vehicules_au_reel_hors_des_parts_des_biens/i))
  // La seconde garde inverse, sur les sorties du registre (MIXTE3-Q2 (A), 22/12/2026).
  const inverseDesSorties = MIGRATION.slice(MIGRATION.search(/create function public\.garder_sorties_d_immobilisations_hors_des_parts_des_biens\(\)/i),
    MIGRATION.search(/create trigger sorties_d_immobilisations_hors_des_parts_des_biens/i))
  const refus = (texte: string) => [...texte.matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1])
  const DES_GARDES_INVERSES = ['vehiculeAvecUnePart', 'sortieAvantUnePart']

  it('chaque refus des trois gardes est redit mot pour mot, et rien d’autre', () => {
    expect(debut).toBeGreaterThan(0)
    expect(garde.length).toBeGreaterThan(1000)
    expect(inverseDesSorties.length).toBeGreaterThan(300)
    expect(refus(garde).length).toBe(8)
    expect(refus(inverse)).toEqual([enSql(REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES.vehiculeAvecUnePart)])
    expect(refus(inverseDesSorties)).toEqual([enSql(REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES.sortieAvantUnePart)])
    const deLaGarde = Object.entries(REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES).filter(([cle]) => !DES_GARDES_INVERSES.includes(cle)).map(([, mot]) => mot)
    expect([...refus(garde)].sort()).toEqual(deLaGarde.map(enSql).sort())
    // Tous sous le code 23514, comme les autres gardes de la base.
    const codes = [garde, inverse, inverseDesSorties].flatMap((t) => [...t.matchAll(/raise exception '(?:[^']|'')*'([^;]*);/g)])
    expect(codes).toHaveLength(10)
    for (const m of codes) expect(m[1]).toMatch(/errcode = '23514'/)
    // La date de la sortie se dit en JJ/MM/AAAA, comme `formatDate` à l'écran ; la première année en cause, la plus petite.
    expect(garde).toContain("to_char(v_sortie, 'DD/MM/YYYY') using errcode = '23514'")
    expect(inverseDesSorties).toContain('select min(p.annee) into v_annee')
  })

  // Ce que l'essai met à la place de `%` : l'exercice figé, la date de la sortie de BD (le 1er juin 2026), la première année en cause.
  const VALEURS_DE_L_ESSAI: Record<string, string> = { apresLaSortie: '01/06/2026', sortieAvantUnePart: '2027' }
  it('chaque refus est éprouvé par l’essai, sous ses mots (l’exercice figé lu sous « L’exercice 2025 est validé »)', () => {
    for (const [cle, mot] of Object.entries(REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES)) {
      expect(ESSAI.includes(enSql(mot).replace('%', VALEURS_DE_L_ESSAI[cle] ?? "L''exercice 2025 est validé")), mot).toBe(true)
    }
  })
})

describe('la part professionnelle des biens, en base : la table', () => {
  it('chaque contrainte nommée est au module, et éprouvée par l’essai sous son nom', () => {
    const nommees = [...TABLE.matchAll(/constraint (\w+) (?:check|unique)\b/g)].map((m) => m[1])
    expect([...nommees].sort()).toEqual([...CONTRAINTES_DES_PARTS_PROFESSIONNELLES].sort())
    for (const c of CONTRAINTES_DES_PARTS_PROFESSIONNELLES) expect(ESSAI.includes(`constraint "${c}"`), c).toBe(true)
  })

  it('la borne de la fraction est celle du module de calcul ; aucun texte libre', () => {
    expect(TABLE).toContain(`part_pro_denominateur <= ${DENOMINATEUR_MAXIMUM}`)
    expect(TABLE).toContain('part_pro_numerateur <= part_pro_denominateur')
    expect(TABLE).not.toMatch(/\btext\b/)
  })

  it('aucune branche client : une seule policy permissive, au cabinet du dossier', () => {
    const toutes = [...MIGRATION.matchAll(/create policy (\w+) on public\.parts_professionnelles_des_biens\b([^;]*)/gi)]
    expect(toutes.filter((p) => p[1] === 'deux_facteurs').every((p) => /^ as restrictive /.test(p[2]))).toBe(true)
    const policies = toutes.filter((p) => p[1] !== 'deux_facteurs')
    expect(policies.map((p) => p[1])).toEqual(['parts_professionnelles_des_biens_cabinet'])
    expect(policies[0][2]).toMatch(/for all to authenticated using \(public\.admin_du_dossier\(dossier_id\)\) with check \(public\.admin_du_dossier\(dossier_id\)\)/)
    expect(MIGRATION).not.toMatch(/client_du_dossier|droits_sur_le_dossier|gere_les_ventes|gere_la_banque/)
  })
})

// ── Le calcul ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

// L'ordinateur de bienMixteDuRegistre.test.ts : 3 000 €, acquis le 01/01/2025, amorti sur trois ans.
const ordinateur = (o: Partial<Immobilisation> = {}): Immobilisation => ({
  id: 'b1', dossier_id: 'd1', piece_id: null, nature_id: null, libelle: 'Ordinateur', valeur: 3000, date_acquisition: '2025-01-01',
  date_mise_en_service: null, duree_annees: 3, created_at: '2025-01-02T10:00:00Z', ...o,
})
const part = (annee: number, numerateur: number, denominateur: number, o: Partial<PartProfessionnelleEnBase> = {}): PartProfessionnelleEnBase => ({
  id: `p-${annee}`, dossier_id: 'd1', immobilisation_id: 'b1', annee, part_pro_numerateur: numerateur, part_pro_denominateur: denominateur,
  cree_par: 'u1', cree_le: '2026-01-15T09:00:00Z', modifiee_le: '2026-01-15T09:00:00Z', ...o,
})
const lues = (...parts: PartProfessionnelleEnBase[]): PartsProfessionnellesDesBiens => ({ etat: 'lues', parts })
// La cession du 01/01/2027 : deux annuités pratiquées (2 000 €), la quote-part de la sortie aux deux tiers (MIXTE2-Q3 (A)).
const cession = (prix: number, o: Partial<SortieEnBase> = {}): SortieEnBase => ({
  id: 's1', dossier_id: 'd1', immobilisation_id: 'b1', nature: 'cession', date_sortie: '2027-01-01', prix, quote_part_numerateur: 2,
  quote_part_denominateur: 3, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null,
  exoneration_denominateur: null, modifiee_le: '2027-01-02T10:00:00Z', ...o,
})
const aJuger = (prixCentimes: number, o: Partial<SortieAJuger> = {}): SortieAJuger => ({
  bien: ordinateur(), nature: 'cession', date: '2027-01-01', prixCentimes, quotePart: { numerateur: 2, denominateur: 3 },
  baseDeductibleCentimes: null, anneesSousBareme: [], deduitsDuCumulReprisCentimes: null, ...o,
})

// La 2035 d'un exercice, l'ordinateur seul au registre (ou les biens dits), sous chacune de ses trois formes.
const declarer = (annee: number, partsDesBiens: PartsProfessionnellesDesBiens, sorties: SortiesDuRegistre = SORTIES_ABSENTES,
  vehiculesAuReel: VehiculesAuReel = VEHICULES_AU_REEL_ABSENTS, immobilisations: Immobilisation[] = [ordinateur()]) => calculerDeclaration2035(
  annee, [], [], immobilisations, cotisationsComptees([], [], 'tresorerie'), [], false, paiementsDesPieces([], [], [], []), [], [],
  PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES,
  PARTS_PERSONNELLES_ABSENTES, sorties, vehiculesAuReel, partsDesBiens)
const declarerADixHuit = (annee: number, sorties: SortiesDuRegistre) => calculerDeclaration2035(
  annee, [], [], [ordinateur()], cotisationsComptees([], [], 'tresorerie'), [], false, paiementsDesPieces([], [], [], []), [], [],
  PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES,
  PARTS_PERSONNELLES_ABSENTES, sorties, VEHICULES_AU_REEL_ABSENTS)
const declarerADixSept = (annee: number, sorties: SortiesDuRegistre) => calculerDeclaration2035(
  annee, [], [], [ordinateur()], cotisationsComptees([], [], 'tresorerie'), [], false, paiementsDesPieces([], [], [], []), [], [],
  PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES,
  sorties, VEHICULES_AU_REEL_ABSENTS)
/** Les parts de l'ordinateur, par année ; une année qui en porte deux lève (le cas se juge à part, plus bas). */
const partsDeLOrdinateur = (parts: PartsProfessionnellesDesBiens) => {
  const m = partsDesAnneesDuBien(parts, 'b1')
  if (m === null) throw new Error('deux parts d’une année')
  return m
}
const cases = (d: ReturnType<typeof declarer>) => valeursDesCases(d, AUCUNE_SAISIE_2035).valeurs

describe('R2 : le partage d’une dotation, au centime, la moitié vers le bas', () => {
  it('les deux tiers de 1 000 € : 666,67 € déduits, 333,33 € à réintégrer', () => {
    expect(partageDeLaDotation(100000, { numerateur: 2, denominateur: 3 })).toEqual({ dotation: 100000, deductible: 66667, partPersonnelle: 33333 })
  })

  it('une moitié exacte de centime va à la part personnelle : jamais un demi-centime déduit que la règle ne donne pas', () => {
    expect(partageDeLaDotation(33333, { numerateur: 1, denominateur: 2 })).toEqual({ dotation: 33333, deductible: 16666, partPersonnelle: 16667 })
  })

  it('toute professionnelle (n = d) : rien à réintégrer ; une dotation nulle : rien', () => {
    expect(partageDeLaDotation(100000, { numerateur: 7, denominateur: 7 })).toEqual({ dotation: 100000, deductible: 100000, partPersonnelle: 0 })
    expect(partageDeLaDotation(0, { numerateur: 1, denominateur: 2 })).toEqual({ dotation: 0, deductible: 0, partPersonnelle: 0 })
  })

  it('une fraction hors des bornes, ou une dotation qui n’est pas un entier positif de centimes, se refuse', () => {
    for (const f of [{ numerateur: 0, denominateur: 3 }, { numerateur: 4, denominateur: 3 }, { numerateur: 1, denominateur: DENOMINATEUR_MAXIMUM + 1 },
      { numerateur: 1.5, denominateur: 3 }]) {
      expect('refus' in partageDeLaDotation(100000, f), JSON.stringify(f)).toBe(true)
    }
    expect('refus' in partageDeLaDotation(-1, { numerateur: 1, denominateur: 2 })).toBe(true)
    expect('refus' in partageDeLaDotation(0.5, { numerateur: 1, denominateur: 2 })).toBe(true)
  })
})

describe('la 2035 : le défaut redressé, les parts lues (conception 71, § 3)', () => {
  it('2025 aux deux tiers : CH garde la dotation entière (1 000 €), CC reçoit la part personnelle (333,33 €)', () => {
    const d = declarer(2025, lues(part(2025, 2, 3)))
    expect(cases(d).get('CH')).toBe(1000)
    expect(cases(d).get('CC')).toBe(333.33)
    expect(d.reintegrationsDesBiensMixtes).toEqual({
      annee: 2025, centimes: 33333, refus: [],
      biens: [{ immobilisationId: 'b1', libelle: 'Ordinateur', part: { numerateur: 2, denominateur: 3 }, dotation: 100000, deductible: 66667, partPersonnelle: 33333 }],
    })
    // Le résultat : celui du chemin des véhicules aux frais réels (bienMixteDuRegistre.test.ts), un déficit de 666,67 €.
    expect(cases(d).get('CR')).toBe(666.67)
  })

  it('une part par année : la moitié en 2025, les trois quarts en 2026 ; une année sans ligne est toute professionnelle', () => {
    const parts = lues(part(2025, 1, 2), part(2026, 3, 4))
    expect(cases(declarer(2025, parts)).get('CC')).toBe(500)
    expect(cases(declarer(2026, parts)).get('CC')).toBe(250)
    expect(cases(declarer(2027, parts)).get('CC')).toBe(0)
    expect(declarer(2027, parts).reintegrationsDesBiensMixtes).toEqual({ annee: 2027, centimes: 0, refus: [], biens: [] })
    for (const a of [2025, 2026, 2027]) expect(cases(declarer(a, parts)).get('CH')).toBe(1000)
  })

  it('l’année de la sortie, la part se prend sur la dotation arrêtée à la veille ; après, rien', () => {
    const sortieDeJuin: SortiesDuRegistre = { etat: 'lues', sorties: [cession(3000, { date_sortie: '2026-07-01' })] }
    const d = declarer(2026, lues(part(2026, 1, 2)), sortieDeJuin)
    // Six mois de dotation (500 €) : la moitié à réintégrer.
    expect(cases(d).get('CH')).toBe(500)
    expect(d.reintegrationsDesBiensMixtes?.centimes).toBe(25000)
    expect(declarer(2027, lues(part(2027, 1, 2)), sortieDeJuin).reintegrationsDesBiensMixtes?.biens.map((b) => b.dotation)).toEqual([0])
  })

  it('un refus tait toute la part des biens dans CC (un report partiel serait plausible et faux), et se dit', () => {
    const autre = ordinateur({ id: 'b2', libelle: 'Téléphone', valeur: 600 })
    const deux = declarer(2025, lues(part(2025, 2, 3), part(2025, 1, 2, { id: 'p-b2', immobilisation_id: 'b2' }),
      part(2025, 1, 2, { id: 'p-b2-bis', immobilisation_id: 'b2' })), SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS, [ordinateur(), autre])
    expect(deux.reintegrationsDesBiensMixtes?.refus).toEqual([{ immobilisationId: 'b2', libelle: 'Téléphone', refus: MOTS_DES_PARTS_PROFESSIONNELLES.deuxPartsPourUneAnnee }])
    expect(deux.reintegrationsDesBiensMixtes?.centimes).toBe(33333)
    expect(reintegrationDesBiensMixtesDeCC(deux.reintegrationsDesBiensMixtes)).toBe(0)
    expect(cases(deux).get('CC')).toBe(0)
    // Le bien d'une part qui n'est plus au registre, de même.
    const absent = declarer(2025, lues(part(2025, 2, 3), part(2025, 1, 2, { id: 'p-x', immobilisation_id: 'x' })))
    expect(absent.reintegrationsDesBiensMixtes?.refus).toEqual([{ immobilisationId: 'x', libelle: '—', refus: MOTS_DES_PARTS_PROFESSIONNELLES.bienAbsent }])
    expect(cases(absent).get('CC')).toBe(0)
  })

  it('R4 : un bien que les véhicules aux frais réels suivent ne porte pas de part ici ; la réintégration du véhicule demeure', () => {
    const ligne: VehiculeAuReelEnBase = {
      id: 'v1', dossier_id: 'd1', annee: 2025, immobilisation_id: 'b1', libelle: null, genre: 'hors_du_plafond', norme_co2: null,
      co2: null, premiere_mise_en_circulation: null, part_pro_numerateur: 2, part_pro_denominateur: 3, loyer_non_deductible: null,
      loyers_de_l_annee: null, location_debut: null, location_fin: null, modifiee_le: '2025-01-02T10:00:00Z',
    }
    const d = declarer(2025, lues(part(2025, 2, 3)), SORTIES_ABSENTES, { etat: 'lus', vehicules: [ligne] })
    expect(d.reintegrationsDesBiensMixtes?.refus.map((r) => r.refus)).toEqual([REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES.bienAuReel])
    // CC : la part du véhicule (333,33 €), jamais deux fois.
    expect(cases(d).get('CC')).toBe(333.33)
  })

  it('le dernier argument qui n’a pas la forme des parts lève, plutôt que de rendre une 2035 qui tairait ce qu’on ne lui a pas dit', () => {
    expect(() => declarer(2025, VEHICULES_AU_REEL_ABSENTS as unknown as PartsProfessionnellesDesBiens)).toThrow(/parts professionnelles des biens/)
  })
})

describe('la 2035 : les parts absentes (le drapeau baissé), celle d’hier à l’octet', () => {
  it('la forme à dix-neuf, les parts absentes, rend exactement la forme à dix-huit, puis celle à dix-sept : aucune clé de plus', () => {
    for (const a of [2025, 2026, 2027]) {
      const sorties: SortiesDuRegistre = { etat: 'lues', sorties: [cession(4000)] }
      const dixNeuf = declarer(a, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES, sorties)
      const dixHuit = declarerADixHuit(a, sorties)
      const dixSept = declarerADixSept(a, sorties)
      expect(dixNeuf).toEqual(dixHuit)
      expect(dixHuit).toEqual(dixSept)
      expect(Object.keys(dixNeuf)).toEqual(Object.keys(dixHuit))
      expect('reintegrationsDesBiensMixtes' in dixNeuf).toBe(false)
      expect([...cases(dixNeuf)]).toEqual([...cases(dixHuit)])
    }
    // Le défaut, tel que bienMixteDuRegistre.test.ts l'établit : CC nulle.
    expect(cases(declarer(2025, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)).get('CC')).toBe(0)
  })
})

describe('R6 : la sortie compte ses amortissements déduits à la part de chaque année', () => {
  it('aux deux tiers chaque année : les déduits sont ce que les deux 2035 ont déduit (666,67 € deux fois), comme hier', () => {
    const parts = partsDeLOrdinateur(lues(part(2025, 2, 3), part(2026, 2, 3)))
    const avec = sortieDUnBienAvecSesParts(aJuger(300000), parts)
    expect(avec).toEqual(sortieDUnBien(aJuger(300000)))
    expect(avec.sortie?.amortissementsDeduits).toBe(133334)
    expect(avec.sortie?.courtTerme).toBe(133333)
  })

  it('la moitié puis les trois quarts : 500 € et 750 € déduits, d’où un court terme de 1 250 € et un long terme de 750 €', () => {
    const parts = partsDeLOrdinateur(lues(part(2025, 1, 2), part(2026, 3, 4)))
    const avec = sortieDUnBienAvecSesParts(aJuger(400000), parts)
    // Le résultat du bien (4 000 − 1 000 = 3 000 €) aux deux tiers de la sortie : 2 000 €.
    expect(avec.sortie?.resultat).toBe(200000)
    expect(avec.sortie?.amortissementsDeduits).toBe(125000)
    expect(avec.sortie?.courtTerme).toBe(125000)
    expect(avec.sortie?.longTerme).toBe(75000)
    // Sans les parts, la quote-part de la sortie pour chaque année : 1 333,34 € déduits.
    const hier = sortieDUnBien(aJuger(400000))
    expect([hier.sortie?.amortissementsDeduits, hier.sortie?.courtTerme, hier.sortie?.longTerme]).toEqual([133334, 133334, 66666])
  })

  it('une année sans ligne garde la quote-part de la sortie (MIXTE2-Q2 (A)) ; la moitié exacte d’un centime va vers le bas, comme la 2035', () => {
    const parts = partsDeLOrdinateur(lues(part(2025, 1, 2)))
    expect(sortieDUnBienAvecSesParts(aJuger(400000), parts).sortie?.amortissementsDeduits).toBe(50000 + 66667)
    // Un bien de 1 000 € sur trois ans : 333,33 € la première année, la moitié vaut 166,665 € — 166,66 € déduits, ce que la 2035 déduit.
    const petit = ordinateur({ valeur: 1000 })
    const deduit2035 = partageDeLaDotation(33333, { numerateur: 1, denominateur: 2 })
    const s = sortieDUnBienAvecSesParts(aJuger(100000, { bien: petit, date: '2027-01-01', quotePart: { numerateur: 1, denominateur: 1 } }),
      partsDeLOrdinateur(lues(part(2025, 1, 2), part(2026, 1, 2))))
    expect('deductible' in deduit2035 && deduit2035.deductible).toBe(16666)
    expect(s.sortie?.amortissementsDeduits).toBe(16666 + 16667)
  })

  it('un cumul repris mixte sans sa part déduite dite refuse la sortie, comme hier ; une part toute professionnelle sous la reprise, non', () => {
    const repris = ordinateur({ cumul_repris: 1000, cumul_repris_au: '2025-12-31' })
    const s = aJuger(400000, { bien: repris, quotePart: { numerateur: 1, denominateur: 1 } })
    expect(sortieDUnBien(s).refus).toBeNull()
    expect(sortieDUnBienAvecSesParts(s, partsDeLOrdinateur(lues(part(2025, 1, 2)))).refus).toMatch(/cumul repris/)
    expect(sortieDUnBienAvecSesParts(s, partsDeLOrdinateur(lues(part(2025, 1, 1)))).refus).toBeNull()
    // Dite, la part déduite du cumul repris l'emporte sur la ligne de l'année reprise.
    expect(sortieDUnBienAvecSesParts({ ...s, deduitsDuCumulReprisCentimes: 50000 }, partsDeLOrdinateur(lues(part(2025, 1, 2)))).refus).toBeNull()
  })

  it('le détail année par année (MIXTE3-Q1 (A)) est le calcul même : chaque année à sa part, sinon à la quote-part de la sortie', () => {
    const parts = partsDeLOrdinateur(lues(part(2025, 1, 2)))
    const s = aJuger(400000)
    expect(deduitsAnneeParAnnee(s, parts)).toEqual({
      repris: null,
      annees: [
        { annee: 2025, dotation: 100000, baseAdmise: null, part: { numerateur: 1, denominateur: 2 }, source: 'annee', deduits: 50000 },
        { annee: 2026, dotation: 100000, baseAdmise: null, part: { numerateur: 2, denominateur: 3 }, source: 'sortie', deduits: 66667 },
      ],
      total: 116667,
    })
    // Son total est celui du jugement, sous toutes les formes : sans part, avec, la sortie en cours d'année, un véhicule limité, un
    // cumul repris (dit, ou le cumul lui-même) ; une sortie que le jugement refuse n'a pas de détail.
    const repris = ordinateur({ cumul_repris: 1000, cumul_repris_au: '2025-12-31' })
    const cas: [SortieAJuger, ReadonlyMap<number, { numerateur: number; denominateur: number }>][] = [
      [s, new Map()], [s, parts], [aJuger(150000, { date: '2026-07-01' }), parts],
      [aJuger(400000, { baseDeductibleCentimes: 180000, anneesSousBareme: [2026] }), partsDeLOrdinateur(lues(part(2025, 3, 4), part(2026, 1, 2)))],
      [aJuger(400000, { bien: repris, quotePart: { numerateur: 1, denominateur: 1 } }), partsDeLOrdinateur(lues(part(2025, 1, 1), part(2026, 1, 2)))],
      [aJuger(400000, { bien: repris, deduitsDuCumulReprisCentimes: 50000 }), partsDeLOrdinateur(lues(part(2025, 1, 2), part(2026, 3, 4)))],
    ]
    for (const [sortie, p] of cas) {
      const jugement = sortieDUnBienAvecSesParts(sortie, p)
      expect(jugement.refus).toBeNull()
      const detail = deduitsAnneeParAnnee(sortie, p)
      expect(detail?.total).toBe(jugement.sortie?.amortissementsDeduits)
      expect((detail?.repris?.centimes ?? 0) + (detail?.annees.reduce((x, a) => x + a.deduits, 0) ?? 0)).toBe(detail?.total)
    }
    // Le véhicule limité : la base admise se dit sur l'année qu'elle limite, pas sur celle du barème.
    const vehicule = deduitsAnneeParAnnee(cas[3][0], cas[3][1])
    expect(vehicule?.annees.map((a) => [a.annee, a.baseAdmise, a.source])).toEqual([[2025, 180000, 'annee'], [2026, null, 'annee']])
    expect(deduitsAnneeParAnnee(cas[5][0], cas[5][1])?.repris).toEqual({ centimes: 50000, au: '2025-12-31', dite: true })
    expect(deduitsAnneeParAnnee(cas[4][0], cas[4][1])?.repris).toEqual({ centimes: 100000, au: '2025-12-31', dite: false })
    expect(deduitsAnneeParAnnee(aJuger(400000, { bien: repris, quotePart: { numerateur: 1, denominateur: 1 } }), partsDeLOrdinateur(lues(part(2025, 1, 2))))).toBeNull()
    expect(deduitsAnneeParAnnee(aJuger(400000, { date: '2024-06-01' }), parts)).toBeNull()
  })

  it('une part mal dite, ou deux parts d’une année, refusent la sortie', () => {
    expect(sortieDUnBienAvecSesParts(aJuger(400000), new Map([[2025, { numerateur: 3, denominateur: 2 }]])).refus).toBe(REFUS_D_UNE_PART_DE_L_ANNEE)
    expect(partsDesAnneesDuBien(lues(part(2025, 1, 2), part(2025, 2, 3, { id: 'p-bis' })), 'b1')).toBeNull()
    const e = plusEtMoinsValuesPourLa2035(2027, [ordinateur()], [cession(4000)], lues(part(2025, 1, 2), part(2025, 2, 3, { id: 'p-bis' })))
    expect(e.refus).toEqual([{ immobilisationId: 'b1', libelle: 'Ordinateur', refus: REFUS_DE_DEUX_PARTS_D_UNE_ANNEE }])
    // Les parts d'un autre bien n'y touchent pas.
    expect(partsDesAnneesDuBien(lues(part(2025, 1, 2, { immobilisation_id: 'b2' })), 'b1')).toEqual(new Map())
  })

  it('la 2035 de l’année de la sortie lit les mêmes parts : CB porte le court terme, la cession d’hier sans elles', () => {
    const sorties: SortiesDuRegistre = { etat: 'lues', sorties: [cession(4000)] }
    const parts = lues(part(2025, 1, 2), part(2026, 3, 4))
    expect(declarer(2027, parts, sorties).plusEtMoinsValues?.courtTermeNet).toBe(125000)
    expect(cases(declarer(2027, parts, sorties)).get('CB')).toBe(1250)
    expect(cases(declarer(2027, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES, sorties)).get('CB')).toBe(1333.34)
    // La même chose que la sortie elle-même, et que les plus-values passées sans la 2035.
    expect(plusEtMoinsValuesPourLa2035(2027, [ordinateur()], sorties.sorties, parts).courtTermeNet).toBe(125000)
    expect(plusEtMoinsValuesPourLa2035(2027, [ordinateur()], sorties.sorties, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES).courtTermeNet).toBe(133334)
  })

  it('les parts sous les mots de la garde : les deux phrases sur deux parts d’une année sont les mêmes', () => {
    expect(REFUS_DE_DEUX_PARTS_D_UNE_ANNEE).toBe(MOTS_DES_PARTS_PROFESSIONNELLES.deuxPartsPourUneAnnee)
    expect(reintegrationsDesBiensMixtesPourLa2035(2025, [], [ordinateur()], SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS))
      .toEqual({ annee: 2025, biens: [], centimes: 0, refus: [] })
    expect(reintegrationDesBiensMixtesDeCC(undefined)).toBe(0)
  })
})

describe('Filet du 01/01/2027 — la dotation de CH passée en centimes s’arrondit, jamais se tronque', () => {
  // 13,05 € sur trois ans : la dotation de 2025 vaut 1 305 / 3 = 435 centimes, soit 4,35 €, et 4,35 × 100 vaut 434,999… en
  // double. La moitié : 217,5 → 217 déduits (la moitié exacte vers le bas, un montant déductible), 218 réintégrés en CC.
  it('un bien de 13,05 € sur trois ans, la moitié en 2025 : 435 centimes partagés en 217 et 218', () => {
    const d = declarer(2025, lues(part(2025, 1, 2)), SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS, [ordinateur({ valeur: 13.05 })])
    expect(d.reintegrationsDesBiensMixtes?.refus).toEqual([])
    expect(d.reintegrationsDesBiensMixtes?.biens[0]).toMatchObject({ dotation: 435, deductible: 217, partPersonnelle: 218 })
    expect(d.reintegrationsDesBiensMixtes?.centimes).toBe(218)
    expect(cases(d).get('CH')).toBe(4.35)
    expect(cases(d).get('CC')).toBe(2.18)
  })
})
