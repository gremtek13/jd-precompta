import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { formatMoney } from './format'
import {
  CONTRAINTES_DES_NATURES, NATURES_ABSENTES, NATURES_DE_RECETTE, NATURES_ET_SEUILS_PROPRES_PREVUS, REFUS_DES_GARDES_DES_NATURES,
  RESERVE_SANS_ACTIVITE_PROPRE, RESERVES_DES_NATURES, SEUILS_DU_I_BIS, TABLES_DES_NATURES_ET_SEUILS_PROPRES, chiffresParNature,
  detailParNature, exerciceParNature, jugerLaFranchiseParNature, jugerLaFranchiseParNatureSelon, nombreDeConstatsParNature,
  reserveDesAnneesNonJugees, RESERVE_DES_RECETTES_SANS_CATEGORIE, reserveDesSeuilsPropres, sourcesHorsDesCategories, type EntreesParNature, type NatureDeRecette,
  type NaturesDeLaFranchise, type RecettesDeLaFranchise,
} from './franchiseParNature'
import type { SourcesDuChiffreDAffaires } from './hausseDuChiffreDAffaires'
import {
  detailDeLaFranchise, jugerLaFranchise, RESERVE_DE_LA_TRESORERIE, RESERVE_SANS_DEBUT, type DebutDeLaFranchise,
} from './seuilsDeLaFranchise'
import { chiffresDeLaFranchise } from './soinsRemboursesDeLaFranchise'
import type { Categorie, LigneBancaire, OperationCaisse, Piece, VentilationBancaire } from './types'
import { ventesFactureesVides } from '../test/ventesFacturees'

// LA FRANCHISE EN BASE PAR NATURE DE RECETTE ET LES SEUILS PROPRES DE L'ART. 293 B, I BIS (TVA4-Q1 (A), TVA3-Q1 (A) ; la préparée
// 39) : le drapeau et les fichiers de la migration, ses mots confrontés à son texte et à son essai, la pureté du module, la table
// des plafonds (BOI-TVA-DECLA-40-20-20260701, § 20, § 40 et § 60), le partage des sources par catégorie, le jugement d'aujourd'hui
// le drapeau baissé, puis le régime général hors des exonérées et les seuils propres, colonne par colonne. Ce que la base fait de
// ses gardes, l'essai le joue : supabase/essais/naturesDeRecetteEtSeuilsPropres.sql. Données FICTIVES.

const RACINE = process.cwd()
const NOM = 'natures_de_recette_et_seuils_propres'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261208090100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/naturesDeRecetteEtSeuilsPropres.sql'), 'utf8')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/franchiseParNature.ts'), 'utf8')
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
/** Un texte de l'application tel qu'une chaîne SQL l'écrit : l'apostrophe droite doublée. */
const enSql = (texte: string) => texte.replace(/'/g, "''")

describe('les natures de recette et les seuils propres : le drapeau et les fichiers', () => {
  it('levé avec la migration rangée dans l’export, une seule fois ; son retour et son essai sont là', () => {
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(f))
    expect(NATURES_ET_SEUILS_PROPRES_PREVUS).toBe(exportee)
    expect(NATURES_ET_SEUILS_PROPRES_PREVUS).toBe(true)
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/schema/\\d{14}_${NOM}\\.sql$`))
    expect(existsSync(resolve(RACINE, 'supabase/essais/naturesDeRecetteEtSeuilsPropres.sql'))).toBe(true)
  })

  it('la migration ne contient aucune suppression (par l’outil) ; le retour retire ses deux tables et ses deux gardes, rien d’autre', () => {
    const code = sansCommentaires(MIGRATION)
    expect(code).not.toMatch(/\b(drop|truncate)\b|\bdelete\s+from\b/i)
    const retour = sansCommentaires(RETOUR)
    expect(retour.match(/\bdrop\b/gi)).toHaveLength(4)
    for (const table of TABLES_DES_NATURES_ET_SEUILS_PROPRES) expect(retour).toContain(`drop table public.${table};`)
    for (const garde of ['garder_natures_de_recette_pour_la_franchise', 'garder_professions_a_seuils_propres'])
      expect(retour).toContain(`drop function public.${garde}();`)
  })

  it('les tables, les natures, les contraintes et les refus du module sont ceux de la migration et de l’essai', () => {
    const code = sansCommentaires(MIGRATION)
    expect([...code.matchAll(/create table public\.(\w+)/gi)].map((m) => m[1])).toEqual([...TABLES_DES_NATURES_ET_SEUILS_PROPRES])
    expect(code).toContain(`check (nature in (${NATURES_DE_RECETTE.map((n) => `'${n}'`).join(', ')}))`)
    for (const contrainte of CONTRAINTES_DES_NATURES) {
      expect(code).toContain(`constraint ${contrainte} `)
      expect(ESSAI).toContain(contrainte)
    }
    for (const refus of Object.values(REFUS_DES_GARDES_DES_NATURES)) {
      expect(code).toContain(`raise exception '${enSql(refus)}' using errcode = '23514';`)
      expect(ESSAI).toContain(`'${enSql(refus)}'`)
    }
  })

  it('le module ne sort nulle part, et n’importe que des modules purs', () => {
    const code = MODULE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    expect(code).not.toMatch(/supabase|\bfetch\s*\(|\bconsole\s*\.|\bDate\b|localStorage|\bimport\s*\(/)
    const imports = [...code.matchAll(/^import\s+(?:type\s+)?[\s\S]*?\sfrom\s+'([^']+)'/gm)].map((m) => m[1]).sort()
    expect(imports).toEqual(['./format', './hausseDuChiffreDAffaires', './seuilsDeLaFranchise', './soinsRemboursesDeLaFranchise', './types'])
  })
})

describe('les plafonds de l’art. 293 B, I bis', () => {
  it('2026 et 2027 : 50 000 € et 55 000 € pour l’activité propre, 35 000 € et 38 500 € pour les autres opérations', () => {
    // § 20 et § 60 du BOI-TVA-DECLA-40-20-20260701 ; 2027, la recodification à droit constant (BOI-RES-TVA-000253-20261007, § 3.1).
    for (const annee of [2026, 2027]) {
      expect(SEUILS_DU_I_BIS[annee]).toEqual({ activitePropre: { base: 50_000, majore: 55_000 }, autres: { base: 35_000, majore: 38_500 } })
    }
    // 2025 : l'article a changé le 1er mars 2025, l'année ne se dit pas d'une ligne.
    expect(SEUILS_DU_I_BIS[2025]).toBeUndefined()
    expect(SEUILS_DU_I_BIS[2028]).toBeUndefined()
  })

  it('la réserve dit les montants de la table, au format des montants', () => {
    const r = reserveDesSeuilsPropres(SEUILS_DU_I_BIS[2026])
    for (const n of [50_000, 55_000, 35_000, 38_500]) expect(r).toContain(formatMoney(n))
    expect(r).toMatch(/BOI-TVA-DECLA-40-10-10, § 140/)
    // TVA4Q1-Q3 (A) : les recettes sans catégorie, jugées aux autres opérations, le disent — un dépassement peut s'annoncer à tort.
    expect(r).toContain(RESERVE_DES_RECETTES_SANS_CATEGORIE)
    expect(RESERVE_DES_RECETTES_SANS_CATEGORIE).toMatch(/ventes facturées et les écritures libres.*à tort/)
  })
})

// ── Les jeux d'essai ──────────────────────────────────────────────────────────────────────────────────────────────────

const D = 'd1'
const categorie = (id: string, compte: string, dossier: string | null = D): Categorie => ({
  id, dossier_id: dossier, code: id, libelle: id, ordre: 10, compte_comptable: compte, poste_2035: 'Recettes',
})
// L'activité propre (des honoraires d'avocat), une activité annexe sans nature, une recette exonérée, une commune.
const HONORAIRES = categorie('cat-honoraires', '706000')
const FORMATION = categorie('cat-formation', '706100')
const EXONEREE = categorie('cat-exoneree', '706200')
const COMMUNE = categorie('cat-commune', '706000', null)

const ligne = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'l', dossier_id: D, compte_bancaire_id: 'cb-essai', date: '2026-03-12', libelle: 'VIR', montant: 100, statut: 'rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
  compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-03-12T09:00:00Z', encaissements_de_factures: false, ...o,
})
let rang = 0
/** Une recette affectée du relevé : un crédit rapproché sous une catégorie. */
const recette = (date: string, montant: number, categorieId: string, id = `l${(rang += 1)}`) =>
  ligne({ id, date, montant, categorie_id: categorieId })

const piece = (o: Partial<Piece>): Piece => ({
  id: 'p', dossier_id: D, uploaded_by: null, source: 'upload', storage_path: `${D}/p.pdf`, nom_fichier: 'x.pdf', storage_hash: null,
  date_piece: '2026-03-10', tiers: null, montant_ht: null, montant_tva: null, montant_ttc: 100, devise: 'EUR', montant_devise: null,
  taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'vente', statut: 'validee',
  confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
  identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
  part_personnelle_centimes: null, created_at: '2026-03-10T00:00:00Z', updated_at: '2026-03-10T00:00:00Z', ...o,
})

const operation = (o: Partial<OperationCaisse>): OperationCaisse => ({
  id: 'o', dossier_id: D, genre: 'recette', date: '2026-03-01', montant: 10, categorie_id: null, taux_tva: null,
  encaissements_du_jour: [], piece_id: null, origine: 'cabinet', remplace_id: null, cree_le: '2026-03-01T08:00:00Z',
  cree_par: 'u', retire_le: null, retire_par: null, ...o,
})

function sources(o: Partial<SourcesDuChiffreDAffaires> = {}): SourcesDuChiffreDAffaires {
  return {
    dossierId: D, piecesDeVente: [], lignes: [], ventilations: [], reglements: [], categories: [HONORAIRES, FORMATION, EXONEREE, COMMUNE],
    ventesFacturees: ventesFactureesVides(D), encaissees: [],
    caisse: { dossierId: D, enBase: false, lignes: [], complete: false, motif: 'la caisse n’est pas en base' },
    ecrituresLibres: ECRITURES_LIBRES_ABSENTES, ...o,
  }
}

const SANS_DEBUT: DebutDeLaFranchise = { etat: 'lu', date: null }
type RecettesLues = Extract<RecettesDeLaFranchise, { etat: 'lues' }>
const recettes = (s: SourcesDuChiffreDAffaires, o: Partial<RecettesLues> = {}): RecettesLues => ({
  etat: 'lues', dossierId: D, sources: s, mouvementsDesSoins: new Set(), assujettiTva: false, debutActivite: SANS_DEBUT, ...o,
})
const natures = (seuilsPropres: boolean, ...lignes: [string, NatureDeRecette][]): NaturesDeLaFranchise => ({
  etat: 'lues', dossierId: D, seuilsPropres, natures: lignes.map(([categorie_id, nature]) => ({ dossier_id: D, categorie_id, nature })),
})
const entrees = (o: Partial<EntreesParNature>): EntreesParNature => ({
  statut: 'franchise', mode: 'tresorerie', aujourdHui: '2026-12-04', anneesValidees: [], recettes: null, natures: NATURES_ABSENTES, ...o,
})
const juger = (o: Partial<EntreesParNature>) => jugerLaFranchiseParNatureSelon(entrees(o), true)

/** Le jugement d'aujourd'hui sur les mêmes recettes : la lecture de lib/seuilsDeLaFranchiseLecture.ts, puis `jugerLaFranchise`. */
function commeAujourdHui(r: RecettesLues, o: Partial<EntreesParNature> = {}) {
  const c = chiffresDeLaFranchise(r.sources, r.mouvementsDesSoins, r.assujettiTva, 'tresorerie')
  if (!c.ok) throw new Error(c.motif)
  const e = entrees(o)
  return jugerLaFranchise({
    statut: e.statut, mode: e.mode, aujourdHui: e.aujourdHui, anneesValidees: e.anneesValidees,
    sources: { etat: 'lues', dossierId: D, chiffreDAffaires: c.chiffreDAffaires, soinsRembourses: c.soinsRembourses, debutActivite: r.debutActivite },
  })
}

// Une année 2026 : 5 000 € exonérés en février, 30 000 € d'honoraires en mars et 15 000 € le 10 septembre, 10 000 € de formation
// en octobre. Au régime d'aujourd'hui, le cumul passe 41 250 € le 10/09 (50 000 €).
const ANNEE_2026 = [
  recette('2026-02-01', 5_000, EXONEREE.id), recette('2026-03-01', 30_000, HONORAIRES.id),
  recette('2026-09-10', 15_000, HONORAIRES.id), recette('2026-10-01', 10_000, FORMATION.id),
]

describe('sourcesHorsDesCategories', () => {
  it('rend les sources mêmes sans catégorie marquée', () => {
    const s = sources({ lignes: ANNEE_2026 })
    expect(sourcesHorsDesCategories(s, new Set())).toBe(s)
  })

  it('une pièce de vente et une part ventilée sortent ; une recette du relevé et une recette de caisse perdent leur catégorie', () => {
    const ventilee = ligne({ id: 'l-vent', date: '2026-05-02', montant: 1_000, ventilee: true })
    const parts: VentilationBancaire[] = [
      { id: 'v1', dossier_id: D, ligne_bancaire_id: 'l-vent', categorie_id: EXONEREE.id, part_personnelle: false, montant: 300, taux_tva: null, created_at: '2026-05-02T09:00:00Z' },
      { id: 'v2', dossier_id: D, ligne_bancaire_id: 'l-vent', categorie_id: FORMATION.id, part_personnelle: false, montant: 700, taux_tva: null, created_at: '2026-05-02T09:00:00Z' },
    ]
    const s = sources({
      piecesDeVente: [piece({ id: 'p-exo', categorie_id: EXONEREE.id, montant_ttc: 400 }), piece({ id: 'p-form', categorie_id: FORMATION.id, montant_ttc: 600 })],
      lignes: [
        ligne({ id: 'l-p-exo', date: '2026-03-15', montant: 400, piece_id: 'p-exo' }), ligne({ id: 'l-p-form', date: '2026-03-16', montant: 600, piece_id: 'p-form' }),
        recette('2026-02-01', 5_000, EXONEREE.id, 'l-exo'), ventilee,
      ],
      ventilations: parts,
      caisse: {
        dossierId: D, enBase: true, complete: true, motif: null,
        lignes: [operation({ id: 'o-exo', categorie_id: EXONEREE.id, montant: 50 }), operation({ id: 'o-form', categorie_id: FORMATION.id, montant: 20 }),
          operation({ id: 'o-apport', genre: 'apport', montant: 100, encaissements_du_jour: null })],
      },
    })
    const hors = sourcesHorsDesCategories(s, new Set([EXONEREE.id]))
    expect(hors.piecesDeVente.map((p) => p.id)).toEqual(['p-form'])
    expect(hors.lignes.find((l) => l.id === 'l-exo')).toEqual({ ...s.lignes[2], categorie_id: null })
    expect(hors.lignes.filter((l) => l.id !== 'l-exo')).toEqual(s.lignes.filter((l) => l.id !== 'l-exo'))
    expect(hors.ventilations.map((v) => v.id)).toEqual(['v2'])
    expect(hors.caisse.lignes.map((o) => [o.id, o.categorie_id])).toEqual([['o-exo', null], ['o-form', FORMATION.id], ['o-apport', null]])
    expect(hors.categories).toBe(s.categories)
    // Par le moteur de l'onglet Estimation : l'ensemble, 400 + 600 + 5 000 + 300 + 700 + 50 + 20 = 7 070 € ; la catégorie
    // exonérée, 400 + 5 000 + 300 + 50 = 5 750 € ; le reste, 600 + 700 + 20 = 1 320 € (l'apport n'est pas une recette).
    const c = chiffresParNature(s, new Set(), new Set([EXONEREE.id]), null, false, 'tresorerie')
    if (!c.ok) throw new Error(c.motif)
    expect(c.entier.chiffreDAffaires('2026-01-01', '2026-12-31')).toBe(707_000)
    expect(c.exonerees('2026-01-01', '2026-12-31')).toBe(575_000)
    expect(c.horsExonerees.chiffreDAffaires('2026-01-01', '2026-12-31')).toBe(132_000)
    expect(c.autres).toBeNull()
  })
})

describe('le drapeau baissé : le jugement d’aujourd’hui, à l’octet', () => {
  const r = recettes(sources({ lignes: ANNEE_2026 }))
  const toutes = natures(true, [HONORAIRES.id, 'activite_propre'], [EXONEREE.id, 'exoneree'])

  it('quelles que soient la case et les natures passées', () => {
    const aujourdhui = commeAujourdHui(r)
    expect(aujourdhui).toEqual({ etat: 'jugee', seuils: 'services', debutActivite: SANS_DEBUT, constats: [
      { nature: 'en_cours_d_annee', annee: 2026, date: '2026-09-10', centimes: 5_000_000, seuil: 41_250, jusquAu: '2026-12-04', depuis: 2_500_000 },
    ] })
    expect(jugerLaFranchiseParNatureSelon(entrees({ recettes: r, natures: toutes }), false)).toEqual(aujourdhui)
    expect(jugerLaFranchiseParNature(entrees({ recettes: r, natures: toutes }))).toEqual(jugerLaFranchiseParNatureSelon(entrees({ recettes: r, natures: toutes }), NATURES_ET_SEUILS_PROPRES_PREVUS))
    expect(detailParNature(jugerLaFranchiseParNatureSelon(entrees({ recettes: r, natures: toutes }), false))).toBe(detailDeLaFranchise(aujourdhui))
  })

  it('les tables absentes, le drapeau levé : le même', () => {
    expect(juger({ recettes: r, natures: NATURES_ABSENTES })).toEqual(commeAujourdHui(r))
  })

  it('levé, sans case ni nature posée : l’objet même d’aujourd’hui, et son détail', () => {
    const j = juger({ recettes: r, natures: natures(false) })
    expect(j).toEqual(commeAujourdHui(r))
    expect(detailParNature(j)).toBe(detailDeLaFranchise(commeAujourdHui(r)))
  })
})

describe('le régime général : le cumul hors des catégories dites exonérées (TVA3-Q1)', () => {
  it('retire les exonérées du cumul et du « depuis », et les dit sur la période du constat ; l’activité propre sans la case ne change rien', () => {
    const j = juger({
      recettes: recettes(sources({ lignes: ANNEE_2026 })),
      natures: natures(false, [EXONEREE.id, 'exoneree'], [HONORAIRES.id, 'activite_propre']),
    })
    expect(j).toEqual({ etat: 'jugee', seuils: 'services', debutActivite: SANS_DEBUT, exonereesMarquees: true, constats: [
      { nature: 'en_cours_d_annee', annee: 2026, date: '2026-09-10', centimes: 4_500_000, seuil: 41_250, jusquAu: '2026-12-04',
        depuis: 2_500_000, exonereesRetirees: 500_000 },
    ] })
    const detail = detailParNature(j)
    expect(detail).toContain(`hors des recettes des catégories que le cabinet dit exonérées (${formatMoney(5_000)})`)
    expect(detail).toContain(RESERVES_DES_NATURES)
    expect(detail).toContain(RESERVE_DE_LA_TRESORERIE)
    expect(detail).toContain(RESERVE_SANS_DEBUT)
    expect(nombreDeConstatsParNature(j)).toBe(1)
    expect(exerciceParNature(j)).toBe(2026)
  })

  it('fait taire un dépassement que les exonérées faisaient seules, et vaut pour une catégorie commune', () => {
    const lignes = [recette('2026-02-01', 20_000, COMMUNE.id), recette('2026-03-01', 30_000, HONORAIRES.id)]
    const r = recettes(sources({ lignes }))
    const aujourdhui = commeAujourdHui(r)
    expect(aujourdhui.etat === 'jugee' && aujourdhui.constats).toHaveLength(1)
    const j = juger({ recettes: r, natures: natures(false, [COMMUNE.id, 'exoneree']) })
    expect(j).toEqual({ etat: 'jugee', seuils: 'services', debutActivite: SANS_DEBUT, exonereesMarquees: true, constats: [] })
    expect(detailParNature(j)).toBeUndefined()
    expect(nombreDeConstatsParNature(j)).toBe(0)
  })

  it('l’année précédente aussi, sur sa période entière ; une recette de caisse exonérée sort comme une recette du relevé', () => {
    const r = recettes(sources({
      lignes: [recette('2025-04-01', 30_000, FORMATION.id)],
      caisse: { dossierId: D, enBase: true, complete: true, motif: null, lignes: [
        operation({ id: 'o1', date: '2025-05-01', montant: 9_000, categorie_id: EXONEREE.id }),
        operation({ id: 'o2', date: '2025-06-01', montant: 8_000, categorie_id: FORMATION.id }),
      ] },
    }))
    const j = juger({ recettes: r, natures: natures(false, [EXONEREE.id, 'exoneree']) })
    // 2025 : 38 000 € hors exonérées, au-delà de 37 500 € ; les 9 000 € de la caisse dits retirés.
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'annee_precedente', annee: 2026, centimes: 3_800_000, seuil: 37_500, exonereesRetirees: 900_000 },
    ])
  })
})

describe('les seuils propres du I bis (TVA4-Q1)', () => {
  // 2025 : 48 000 € d'honoraires (sous 50 000 €), 36 000 € de formation (au-delà de 35 000 €). 2026 : 7 000 € exonérés, 38 000 €
  // de formation le 01/03 et 1 000 € le 20/05 (39 000 € : au-delà de 38 500 € le 20/05), 54 000 € d'honoraires le 01/04 et 2 000 €
  // le 15/05 (56 000 € : au-delà de 55 000 € le 15/05, le premier).
  const lignes = [
    recette('2025-06-01', 48_000, HONORAIRES.id), recette('2025-07-01', 36_000, FORMATION.id),
    recette('2026-02-01', 7_000, EXONEREE.id), recette('2026-03-01', 38_000, FORMATION.id), recette('2026-04-01', 54_000, HONORAIRES.id),
    recette('2026-05-15', 2_000, HONORAIRES.id), recette('2026-05-20', 1_000, FORMATION.id),
  ]
  const avocat = natures(true, [HONORAIRES.id, 'activite_propre'], [EXONEREE.id, 'exoneree'])

  it('chaque colonne contre son plafond ; en cours d’année, le premier jour où l’un passe ; 2025 dite non jugée', () => {
    const j = juger({ recettes: recettes(sources({ lignes })), natures: avocat })
    expect(j).toEqual({
      etat: 'jugee', seuils: 'propres', debutActivite: SANS_DEBUT, anneesNonJugees: [2025], activitePropreMarquee: true, exonereesMarquees: true,
      constats: [
        { nature: 'annee_precedente', annee: 2026, colonne: 'autres', centimes: 3_600_000, seuil: 35_000 },
        // Les recettes encaissées depuis le 15/05 : 2 000 € d'honoraires et 1 000 € de formation, hors exonérées.
        { nature: 'en_cours_d_annee', annee: 2026, colonne: 'activite_propre', date: '2026-05-15', centimes: 5_600_000, seuil: 55_000,
          jusquAu: '2026-12-04', depuis: 300_000 },
      ],
    })
    const detail = detailParNature(j) ?? ''
    expect(detail).toContain(`Recettes de 2025 des autres opérations : ${formatMoney(36_000)}, au-delà du seuil de ${formatMoney(35_000)}`)
    expect(detail).toContain(`Recettes de 2026 des opérations de l’activité propre : le cumul depuis le 1er janvier passe au-delà du seuil de ${formatMoney(55_000)} le 15/05/2026`)
    expect(detail).toContain('l’un des plafonds passé')
    expect(detail).toContain(reserveDesSeuilsPropres(SEUILS_DU_I_BIS[2026]))
    expect(detail).toContain(reserveDesAnneesNonJugees([2025]))
    expect(detail).not.toContain(RESERVE_SANS_ACTIVITE_PROPRE)
    expect(nombreDeConstatsParNature(j)).toBe(2)
    expect(exerciceParNature(j)).toBe(2026)
  })

  it('les autres opérations les premières : leur colonne, et les exonérées dites sur elle seule', () => {
    const j = juger({
      recettes: recettes(sources({ lignes: [recette('2026-02-01', 7_000, EXONEREE.id), recette('2026-03-01', 38_501, FORMATION.id),
        recette('2026-04-01', 60_000, HONORAIRES.id)] })),
      natures: avocat,
    })
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'en_cours_d_annee', annee: 2026, colonne: 'autres', date: '2026-03-01', centimes: 3_850_100, seuil: 38_500,
        jusquAu: '2026-12-04', depuis: 9_850_100, exonereesRetirees: 700_000 },
    ])
  })

  it('« excède » et « dépassé » : strictement au-delà, le plafond atteint au centime ne se dit pas', () => {
    // 2025 : 50 000 € d'activité propre et 35 000 € d'autres opérations, pile ; 2026 : 55 000 € et 38 500 €, pile.
    const pile = [
      recette('2025-03-01', 50_000, HONORAIRES.id), recette('2025-04-01', 35_000, FORMATION.id),
      recette('2026-03-01', 55_000, HONORAIRES.id), recette('2026-04-01', 38_500, FORMATION.id),
    ]
    expect(juger({ recettes: recettes(sources({ lignes: pile })), natures: avocat })).toMatchObject({ seuils: 'propres', constats: [] })
    const unCentime = [...pile, recette('2025-12-31', 0.01, FORMATION.id), recette('2026-06-01', 0.01, HONORAIRES.id)]
    const j = juger({ recettes: recettes(sources({ lignes: unCentime })), natures: avocat })
    expect(j.etat === 'jugee' && j.constats.map((k) => [k.nature, k.colonne, k.centimes])).toEqual([
      ['annee_precedente', 'autres', 3_500_001], ['en_cours_d_annee', 'activite_propre', 5_500_001],
    ])
  })

  it('à jour égal, l’activité propre ; sans nature « activité propre », toutes les recettes aux plafonds des autres opérations', () => {
    const egal = [recette('2026-03-01', 55_001, HONORAIRES.id), recette('2026-03-01', 38_501, FORMATION.id)]
    const j = juger({ recettes: recettes(sources({ lignes: egal })), natures: avocat })
    expect(j.etat === 'jugee' && j.constats.map((k) => k.colonne)).toEqual(['activite_propre'])
    const sans = juger({ recettes: recettes(sources({ lignes: [recette('2026-03-01', 40_000, HONORAIRES.id)] })), natures: natures(true) })
    expect(sans).toMatchObject({ seuils: 'propres', activitePropreMarquee: false, constats: [{ colonne: 'autres', seuil: 38_500 }] })
    expect(sans).not.toHaveProperty('exonereesMarquees')
    expect(detailParNature(sans)).toContain(RESERVE_SANS_ACTIVITE_PROPRE)
  })

  it('l’année du début d’activité : les deux plafonds ajustés aux jours d’activité (§ 40)', () => {
    // Un début le 01/07/2026, 184 jours : 38 500 € x 184 / 365 = 19 408,21 € ; 55 000 € x 184 / 365 = 27 726,02 €.
    const debut: DebutDeLaFranchise = { etat: 'lu', date: '2026-07-01' }
    const j = juger({
      recettes: recettes(sources({ lignes: [recette('2026-09-01', 19_500, FORMATION.id), recette('2026-09-02', 20_000, HONORAIRES.id)] }), { debutActivite: debut }),
      natures: avocat,
    })
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'en_cours_d_annee', annee: 2026, colonne: 'autres', date: '2026-09-01', centimes: 1_950_000, seuil: 38_500,
        jusquAu: '2026-12-04', depuis: 3_950_000, prorata: { debut: '2026-07-01', jours: 184, seuilCentimes: 1_940_821 } },
    ])
    const detail = detailParNature(j) ?? ''
    expect(detail).toContain(`du seuil de ${formatMoney(19_408.21)} (${formatMoney(38_500)} ajusté aux 184 jours`)
    // L'année d'avant le début n'a pas de recettes, mais n'est pas dans la table : elle se dit non jugée.
    expect(j).toMatchObject({ anneesNonJugees: [2025] })
    expect(detail).toContain(reserveDesAnneesNonJugees([2025]))
  })

  it('une année validée ne se juge ni ne se dit ; 2025 seule non validée, dite non jugée', () => {
    const r = recettes(sources({ lignes }))
    expect(juger({ recettes: r, natures: avocat, anneesValidees: [2025, 2026] }))
      .toMatchObject({ seuils: 'propres', constats: [], anneesNonJugees: [] })
    expect(juger({ recettes: r, natures: avocat, anneesValidees: [2026] }))
      .toMatchObject({ seuils: 'propres', constats: [], anneesNonJugees: [2025] })
  })

  it('les soins remboursés se retirent de la colonne qui les comptait, et s’y disent', () => {
    const soin = recette('2025-03-01', 2_000, HONORAIRES.id, 'l-soin')
    const j = juger({
      recettes: recettes(sources({ lignes: [recette('2025-02-01', 51_000, HONORAIRES.id), soin] }), { mouvementsDesSoins: new Set(['l-soin']) }),
      natures: avocat,
    })
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'annee_precedente', annee: 2026, colonne: 'activite_propre', centimes: 5_100_000, seuil: 50_000, soinsRetires: 200_000 },
    ])
    expect(detailParNature(j)).toContain(`hors des crédits du relevé associés à des paiements de l’assurance maladie (${formatMoney(2_000)})`)
  })
})

describe('ce qui ne se juge pas', () => {
  const r = recettes(sources({ lignes: ANNEE_2026 }))

  it('hors de la franchise, ou sans lecture', () => {
    expect(juger({ statut: 'redevable', recettes: r, natures: natures(true) })).toEqual({ etat: 'sans_objet' })
    expect(juger({ statut: null, recettes: r })).toEqual({ etat: 'sans_objet' })
    expect(juger({ recettes: null, natures: natures(true) })).toEqual({ etat: 'sans_objet' })
  })

  it('se tait sur des recettes ou des natures lues en partie, ou d’un autre dossier', () => {
    expect(juger({ recettes: { etat: 'illisible', dossierId: D, motif: 'coupée' }, natures: natures(true) }))
      .toEqual({ etat: 'illisible', motif: 'coupée' })
    expect(juger({ recettes: r, natures: { etat: 'illisibles', dossierId: D, motif: '3 natures sur 5' } }))
      .toEqual({ etat: 'illisible', motif: '3 natures sur 5' })
    const autre = { etat: 'illisible', motif: 'les natures de recette lues ne sont pas celles de ce dossier' }
    expect(juger({ recettes: r, natures: { etat: 'lues', dossierId: 'd2', seuilsPropres: false, natures: [] } })).toEqual(autre)
    expect(juger({ recettes: r, natures: { etat: 'lues', dossierId: D, seuilsPropres: false,
      natures: [{ dossier_id: 'd2', categorie_id: EXONEREE.id, nature: 'exoneree' }] } })).toEqual(autre)
    expect(detailParNature(juger({ recettes: r, natures: { etat: 'illisibles', dossierId: D, motif: 'x' } }))).toBeUndefined()
  })

  it('une caisse lue en partie : le motif, rien de calculé', () => {
    const caisse = { dossierId: D, enBase: true, complete: false, motif: '500 lues sur 900', lignes: [] }
    const j = juger({ recettes: recettes(sources({ lignes: ANNEE_2026, caisse })), natures: natures(true, [EXONEREE.id, 'exoneree']) })
    expect(j).toEqual({ etat: 'illisible', motif: '500 lues sur 900' })
  })
})

describe('Filet du 01/01/2027 — le plafond ajusté de l’année précédente, et les soins dits au régime général', () => {
  const avocat = natures(true, [HONORAIRES.id, 'activite_propre'], [EXONEREE.id, 'exoneree'])
  const debut: DebutDeLaFranchise = { etat: 'lu', date: '2026-07-01' }

  it('seuils propres, l’année d’après le début : le plafond de base ajusté aux jours d’activité (art. 293 D, III ; BOI-TVA-DECLA-40-20, § 40)', () => {
    // Début le 01/07/2026, 184 jours (31 + 31 + 30 + 31 + 30 + 31) : 50 000 € × 184 / 365 = 25 205,479 € → 2 520 547 c.
    // 26 000 € d'honoraires encaissés le 01/09/2026 le passent : la franchise perdue au 1er janvier 2027.
    const j = juger({
      aujourdHui: '2027-01-15', anneesValidees: [2026], natures: avocat,
      recettes: recettes(sources({ lignes: [recette('2026-09-01', 26_000, HONORAIRES.id)] }), { debutActivite: debut }),
    })
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'annee_precedente', annee: 2027, colonne: 'activite_propre', centimes: 2_600_000, seuil: 50_000,
        prorata: { debut: '2026-07-01', jours: 184, seuilCentimes: 2_520_547 } },
    ])
    // Au plafond ajusté pile (25 205,47 €) : rien ne passe.
    const pile = juger({
      aujourdHui: '2027-01-15', anneesValidees: [2026], natures: avocat,
      recettes: recettes(sources({ lignes: [recette('2026-09-01', 25_205.47, HONORAIRES.id)] }), { debutActivite: debut }),
    })
    expect(pile.etat === 'jugee' && pile.constats).toEqual([])
  })

  it('régime général avec des exonérées : les soins remboursés se disent sur le cumul entier', () => {
    // 3 000 € exonérés le 01/02/2026, associés à l'assurance maladie ; 42 000 € de formation le 01/03/2026, au-delà de 41 250 €.
    const j = juger({
      recettes: recettes(sources({ lignes: [recette('2026-02-01', 3_000, EXONEREE.id, 'l-soin'), recette('2026-03-01', 42_000, FORMATION.id)] }),
        { mouvementsDesSoins: new Set(['l-soin']) }),
      natures: natures(false, [EXONEREE.id, 'exoneree']),
    })
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'en_cours_d_annee', annee: 2026, date: '2026-03-01', centimes: 4_200_000, seuil: 41_250, jusquAu: '2026-12-04',
        depuis: 4_200_000, soinsRetires: 300_000 },
    ])
    expect(detailParNature(j)).toContain(formatMoney(3_000))
  })
})
