import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { formatMoney } from './format'
import {
  NATURES_ABSENTES, NATURES_DE_RECETTE, type EntreesParNature, type NaturesDeLaFranchise, type RecettesDeLaFranchise,
} from './franchiseParNature'
import {
  detailDesRecettesTaxables, franchiseALire, jugerLesRecettesTaxables, jugerLesRecettesTaxablesSelon, LIBELLE_DES_RECETTES_TAXABLES,
  NATURE_TAXABLE, NATURE_TAXABLE_PREVUE, noteDeLaNatureTaxable, nombreDeConstatsTaxables, phraseDuConstatTaxable,
  REFUS_TAXABLE_HORS_D_UN_EXONERE, REFUS_TAXABLE_PAS_EN_BASE, refusDeLaNatureTaxable, refusDesNaturesTaxablesALaRestauration,
  refusTaxableStatutIllisible, RESERVE_DES_RECETTES_TAXABLES, RESERVE_DES_SEUILS_PROPRES_D_UN_EXONERE, STATUT_SANS_OBJET,
  type JugementDesRecettesTaxables,
} from './franchiseDesRecettesTaxables'
import type { SourcesDuChiffreDAffaires } from './hausseDuChiffreDAffaires'
import { formeDuGroupe } from './pluriel'
import {
  RESERVE_DE_L_ENGAGEMENT, RESERVE_DE_LA_TRESORERIE, RESERVE_DU_PRORATA, RESERVE_SANS_DEBUT, type DebutDeLaFranchise,
} from './seuilsDeLaFranchise'
import type { Categorie, LigneBancaire, Piece } from './types'
import { ventesFactureesVides } from '../test/ventesFacturees'

// LES RECETTES TAXABLES D'UN DOSSIER EXONÉRÉ, CONFRONTÉES AUX SEUILS DE LA FRANCHISE EN BASE (TVACMP-Q1 (A) ; la préparée 43) : le
// drapeau et les fichiers de la migration, la pureté du module, le jugement — baissé, sans objet ; levé, les seules catégories
// « taxable » d'un dossier exonéré, par le moteur de l'onglet Estimation, les soins exonérés hors du cumul, les seuils et le prorata
// de lib/seuilsDeLaFranchise.ts —, ses mots (BOI-TVA-DECLA-40-10-10, § 230 ; art. 293 B, I et II, art. 261, 4, 1° du CGI), les règles
// de l'écran des natures, la lecture de la Vue d'ensemble et la restauration. Ce que la base fait de la nature, l'essai le joue :
// supabase/essais/natureTaxableDesRecettes.sql. Données FICTIVES.

const RACINE = process.cwd()
const NOM = 'nature_taxable_des_recettes'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261209130100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/natureTaxableDesRecettes.sql'), 'utf8')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/franchiseDesRecettesTaxables.ts'), 'utf8')
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
const liste = (natures: readonly string[]) => `check (nature in (${natures.map((n) => `'${n}'`).join(', ')}))`

describe('la nature « taxable » : le drapeau et les fichiers', () => {
  it('levé avec la migration rangée dans l’export (310, collée le 10/12/2026), une seule fois ; son retour et son essai sont là', () => {
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(f))
    expect(NATURE_TAXABLE_PREVUE).toBe(exportee)
    expect(NATURE_TAXABLE_PREVUE).toBe(true)
    expect(LA_MIGRATION).toEqual(['supabase/schema/20261210090100_nature_taxable_des_recettes.sql'])
    expect(existsSync(resolve(RACINE, 'supabase/essais/natureTaxableDesRecettes.sql'))).toBe(true)
  })

  it('la migration élargit la contrainte des natures, rien d’autre : ni table, ni fonction, ni policy, ni droit, ni ligne', () => {
    const code = sansCommentaires(MIGRATION)
    // À coller : le seul mot qui retire, la contrainte qu'elle repose aussitôt, élargie, dans la même instruction.
    expect(code.match(/\bdrop\b/gi)).toHaveLength(1)
    expect(code).toContain('drop constraint natures_de_recette_pour_la_franchise_nature,\n  add constraint natures_de_recette_pour_la_franchise_nature '
      + liste([...NATURES_DE_RECETTE, NATURE_TAXABLE]))
    expect(code).not.toMatch(/\btruncate\b|\bdelete\s+from\b|\binsert\s+into\b|\bupdate\s+public\./i)
    expect(code).not.toMatch(/\bcreate\s+(or\s+replace\s+)?(table|function|policy|trigger)\b|\bgrant\b|\brevoke\b|\balter\s+policy\b/i)
    // La garde de tête relit la contrainte de la 307, la garde de fin celle qu'elle pose.
    expect(code).toContain('\'CHECK ((nature = ANY (ARRAY[\'\'exoneree\'\'::text, \'\'activite_propre\'\'::text])))\'')
    expect(code).toContain('\'CHECK ((nature = ANY (ARRAY[\'\'exoneree\'\'::text, \'\'activite_propre\'\'::text, \'\'taxable\'\'::text])))\'')
    expect(code).toContain('elle ne s\'\'applique pas deux fois')
  })

  it('le retour rend la contrainte de la 307 et refuse tant qu’une catégorie porte « taxable » ; l’essai attend la migration', () => {
    const retour = sansCommentaires(RETOUR)
    expect(retour.match(/\bdrop\b/gi)).toHaveLength(1)
    expect(retour).toContain(liste(NATURES_DE_RECETTE))
    expect(retour).toContain('where n.nature = \'taxable\'')
    expect(ESSAI).toContain('EN ATTENTE de la migration nature_taxable_des_recettes')
    expect(ESSAI).toContain('natures_de_recette_pour_la_franchise_nature')
  })

  it('le module ne sort nulle part, et n’importe que des modules purs', () => {
    const code = MODULE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    expect(code).not.toMatch(/supabase|\bfetch\s*\(|\bconsole\s*\.|\bDate\b|localStorage|\bimport\s*\(/)
    const imports = [...code.matchAll(/^import\s+(?:type\s+)?[\s\S]*?\sfrom\s+'([^']+)'/gm)].map((m) => m[1]).sort()
    expect(imports).toEqual(['./format', './franchiseParNature', './pluriel', './seuilsDeLaFranchise', './soinsRemboursesDeLaFranchise', './types'])
  })
})

// ── Les jeux d'essai ──────────────────────────────────────────────────────────────────────────────────────────────────

const D = 'd1'
const categorie = (id: string, compte: string, dossier: string | null = D): Categorie => ({
  id, dossier_id: dossier, code: id, libelle: id, ordre: 10, compte_comptable: compte, poste_2035: 'Recettes',
})
// Des soins (sans nature : exonérés dans un dossier exonéré), des expertises et une redevance de collaborateur (taxables), une commune.
const SOINS = categorie('cat-soins', '706000')
const EXPERTISES = categorie('cat-expertises', '706100')
const REDEVANCE = categorie('cat-redevance', '708300')
const COMMUNE = categorie('cat-commune', '706000', null)

const ligne = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'l', dossier_id: D, compte_bancaire_id: 'cb-essai', date: '2026-03-12', libelle: 'VIR', montant: 100, statut: 'rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
  compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-03-12T09:00:00Z', encaissements_de_factures: false, ...o,
})
let rang = 0
/** Une recette affectée du relevé : un crédit rapproché sous une catégorie. */
const recette = (date: string, montant: number, categorieId: string, id = `l${(rang += 1)}`) => ligne({ id, date, montant, categorie_id: categorieId })

const piece = (o: Partial<Piece>): Piece => ({
  id: 'p', dossier_id: D, uploaded_by: null, source: 'upload', storage_path: `${D}/p.pdf`, nom_fichier: 'x.pdf', storage_hash: null,
  date_piece: '2026-03-10', tiers: null, montant_ht: null, montant_tva: null, montant_ttc: 100, devise: 'EUR', montant_devise: null,
  taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'vente', statut: 'validee',
  confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
  identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
  part_personnelle_centimes: null, created_at: '2026-03-10T00:00:00Z', updated_at: '2026-03-10T00:00:00Z', ...o,
})

function sources(o: Partial<SourcesDuChiffreDAffaires> = {}): SourcesDuChiffreDAffaires {
  return {
    dossierId: D, piecesDeVente: [], lignes: [], ventilations: [], reglements: [], categories: [SOINS, EXPERTISES, REDEVANCE, COMMUNE],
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
type NaturesLues = Extract<NaturesDeLaFranchise, { etat: 'lues' }>
const natures = (seuilsPropres: boolean, ...lignes: [string, 'exoneree' | 'activite_propre' | 'taxable'][]): NaturesLues => ({
  etat: 'lues', dossierId: D, seuilsPropres, natures: lignes.map(([categorie_id, nature]) => ({ dossier_id: D, categorie_id, nature })),
})
const TAXABLES = natures(false, [EXPERTISES.id, 'taxable'], [REDEVANCE.id, 'taxable'])
const entrees = (o: Partial<EntreesParNature>): EntreesParNature => ({
  statut: 'exonere', mode: 'tresorerie', aujourdHui: '2026-12-04', anneesValidees: [], recettes: null, natures: NATURES_ABSENTES, ...o,
})
const juger = (o: Partial<EntreesParNature>) => jugerLesRecettesTaxablesSelon(entrees(o), true)

// Une année 2026 : 80 000 € de soins ; 30 000 € d'expertises le 01/03, 12 000 € de redevance le 03/08 et 5 000 € d'expertises le
// 15/11. Les recettes taxables passent 41 250 € le 03/08 (42 000 €) ; avec les soins, on aurait dit le dépassement dès février.
const ANNEE_2026 = [
  recette('2026-02-01', 80_000, SOINS.id), recette('2026-03-01', 30_000, EXPERTISES.id),
  recette('2026-08-03', 12_000, REDEVANCE.id), recette('2026-11-15', 5_000, EXPERTISES.id),
]

describe('le jugement : sans objet, illisible', () => {
  const r = recettes(sources({ lignes: ANNEE_2026 }))

  it('le drapeau baissé (passé, l’état d’hier) : sans objet, quelles que soient les entrées ; levé (le vrai), jugé', () => {
    expect(jugerLesRecettesTaxables(entrees({ recettes: r, natures: TAXABLES }))).toEqual(juger({ recettes: r, natures: TAXABLES }))
    expect(jugerLesRecettesTaxablesSelon(entrees({ recettes: r, natures: TAXABLES }), false)).toEqual({ etat: 'sans_objet' })
  })

  it('hors d’un dossier exonéré, sans lecture, sans les tables, sans catégorie « taxable » : sans objet', () => {
    for (const statut of ['franchise', 'redevable', null] as const) expect(juger({ statut, recettes: r, natures: TAXABLES })).toEqual({ etat: 'sans_objet' })
    expect(juger({ recettes: null, natures: TAXABLES })).toEqual({ etat: 'sans_objet' })
    expect(juger({ recettes: r, natures: NATURES_ABSENTES })).toEqual({ etat: 'sans_objet' })
    expect(juger({ recettes: r, natures: natures(true, [EXPERTISES.id, 'exoneree'], [REDEVANCE.id, 'activite_propre']) })).toEqual({ etat: 'sans_objet' })
  })

  it('des recettes ou des natures lues en partie, ou d’un autre dossier : illisible, le motif', () => {
    expect(juger({ recettes: { etat: 'illisible', dossierId: D, motif: 'coupée' }, natures: TAXABLES })).toEqual({ etat: 'illisible', motif: 'coupée' })
    expect(juger({ recettes: r, natures: { etat: 'illisibles', dossierId: D, motif: 'refus' } })).toEqual({ etat: 'illisible', motif: 'refus' })
    expect(juger({ recettes: r, natures: { ...TAXABLES, dossierId: 'd2' } })).toMatchObject({ etat: 'illisible' })
    const etrangere: NaturesDeLaFranchise = { etat: 'lues', dossierId: D, seuilsPropres: false, natures: [{ dossier_id: 'd2', categorie_id: EXPERTISES.id, nature: 'taxable' }] }
    expect(juger({ recettes: r, natures: etrangere })).toMatchObject({ etat: 'illisible' })
  })
})

describe('le jugement : les seules recettes taxables, aux seuils de la franchise', () => {
  it('en cours d’année : le jour, le cumul des seules catégories « taxable », les recettes encaissées depuis', () => {
    const j = juger({ recettes: recettes(sources({ lignes: ANNEE_2026 })), natures: TAXABLES })
    expect(j).toEqual({
      etat: 'jugee', seuils: 'services', debutActivite: SANS_DEBUT, seuilsPropres: false,
      constats: [{
        nature: 'en_cours_d_annee', annee: 2026, date: '2026-08-03', centimes: 4_200_000, seuil: 41_250, jusquAu: '2026-12-04', depuis: 1_700_000,
      }],
    })
    expect(nombreDeConstatsTaxables(j)).toBe(1)
  })

  it('l’année précédente : au-delà de 37 500 €, plus de franchise pour ces opérations dès le 1er janvier', () => {
    const lignes = [recette('2025-02-01', 90_000, SOINS.id), recette('2025-05-01', 38_000, EXPERTISES.id)]
    const j = juger({ recettes: recettes(sources({ lignes })), natures: TAXABLES })
    expect(j).toMatchObject({ etat: 'jugee', constats: [{ nature: 'annee_precedente', annee: 2026, centimes: 3_800_000, seuil: 37_500 }] })
    // Sous le seuil, rien ; les soins seuls ne se jugent jamais.
    expect(nombreDeConstatsTaxables(juger({ recettes: recettes(sources({ lignes: [recette('2025-05-01', 37_500, EXPERTISES.id)] })), natures: TAXABLES }))).toBe(0)
    expect(nombreDeConstatsTaxables(juger({ recettes: recettes(sources({ lignes: [recette('2026-05-01', 500_000, SOINS.id)] })), natures: TAXABLES }))).toBe(0)
  })

  it('une commune marquée « taxable » pour ce dossier, et une pièce de vente sous une catégorie « taxable », se comptent', () => {
    const lignes = [recette('2026-04-01', 41_000, COMMUNE.id), ligne({ id: 'l-p', date: '2026-06-10', montant: 400, piece_id: 'p-exp' })]
    const piecesDeVente = [piece({ id: 'p-exp', categorie_id: EXPERTISES.id, montant_ttc: 400, date_piece: '2026-06-01' })]
    const j = juger({ recettes: recettes(sources({ lignes, piecesDeVente })), natures: natures(false, [COMMUNE.id, 'taxable'], [EXPERTISES.id, 'taxable']) })
    expect(j).toMatchObject({ etat: 'jugee', constats: [{ nature: 'en_cours_d_annee', date: '2026-06-10', centimes: 4_140_000 }] })
  })

  it('les soins remboursés rangés sous une catégorie « taxable » sortent du cumul et se disent ; ceux d’une autre catégorie, non', () => {
    // Un crédit associé à des paiements de l'assurance maladie, rangé par erreur sous les expertises, et un autre sous les soins.
    const lignes = [...ANNEE_2026, recette('2026-07-01', 3_000, EXPERTISES.id, 'l-am'), recette('2026-07-02', 2_000, SOINS.id, 'l-am2')]
    const j = juger({ recettes: recettes(sources({ lignes }), { mouvementsDesSoins: new Set(['l-am', 'l-am2']) }), natures: TAXABLES })
    expect(j).toMatchObject({
      etat: 'jugee', constats: [{ nature: 'en_cours_d_annee', date: '2026-08-03', centimes: 4_200_000, soinsRetires: 300_000 }],
    })
    if (j.etat !== 'jugee') throw new Error('jugée')
    expect(phraseDuConstatTaxable(j.constats[0])).toContain(`rangés sous une catégorie dite taxable (${formatMoney(3_000)})`)
  })

  it('l’année du début : le seuil majoré ajusté aux jours d’activité, et la réserve du prorata', () => {
    // Début le 01/07/2026 : 184 jours ; 41 250 € × 184 / 365 = 20 794,52 € (tronqué au centime).
    const lignes = [recette('2026-09-01', 21_000, EXPERTISES.id), recette('2026-08-01', 50_000, SOINS.id)]
    const j = juger({ recettes: recettes(sources({ lignes }), { debutActivite: { etat: 'lu', date: '2026-07-01' } }), natures: TAXABLES })
    expect(j).toMatchObject({
      etat: 'jugee',
      constats: [{ nature: 'en_cours_d_annee', date: '2026-09-01', centimes: 2_100_000, prorata: { debut: '2026-07-01', jours: 184, seuilCentimes: 2_079_452 } }],
    })
    expect(detailDesRecettesTaxables(j)).toContain('ajusté aux 184 jours d’activité')
    expect(detailDesRecettesTaxables(j)).toContain(RESERVE_DU_PRORATA)
  })

  it('une année validée ne se dit plus ; en engagement, les seuils de l’ensemble des opérations', () => {
    expect(nombreDeConstatsTaxables(juger({ recettes: recettes(sources({ lignes: ANNEE_2026 })), natures: TAXABLES, anneesValidees: [2026] }))).toBe(0)
    expect(juger({ recettes: recettes(sources({ lignes: ANNEE_2026 })), natures: TAXABLES, mode: 'engagement' })).toMatchObject({ etat: 'jugee', seuils: 'ensemble' })
  })

  it('la case « seuils propres » d’un dossier exonéré n’est pas lue, et le détail le dit', () => {
    const avecLaCase = natures(true, [EXPERTISES.id, 'taxable'], [REDEVANCE.id, 'taxable'], [SOINS.id, 'activite_propre'])
    const j = juger({ recettes: recettes(sources({ lignes: ANNEE_2026 })), natures: avecLaCase })
    expect(j).toMatchObject({ etat: 'jugee', seuilsPropres: true, constats: [{ date: '2026-08-03', centimes: 4_200_000, seuil: 41_250 }] })
    expect(detailDesRecettesTaxables(j)).toContain(RESERVE_DES_SEUILS_PROPRES_D_UN_EXONERE)
  })
})

describe('les mots du point', () => {
  it('le libellé s’accorde ; le détail dit chaque constat, puis ses réserves, sans conseil', () => {
    expect(formeDuGroupe(1, LIBELLE_DES_RECETTES_TAXABLES)).toBe('seuil de la franchise en base dépassé par les recettes dites taxables — leur TVA est à examiner')
    expect(formeDuGroupe(2, LIBELLE_DES_RECETTES_TAXABLES)).toBe('seuils de la franchise en base dépassés par les recettes dites taxables — leur TVA est à examiner')
    const j = juger({ recettes: recettes(sources({ lignes: ANNEE_2026 })), natures: TAXABLES })
    const detail = detailDesRecettesTaxables(j)!
    expect(detail.startsWith('Recettes taxables de 2026 : le cumul depuis le 1er janvier passe au-delà du seuil de ')).toBe(true)
    expect(detail).toContain('la TVA est due sur ces opérations à compter de ce jour (art. 293 B, II du CGI) ; les soins exonérés (art. 261, 4, 1° du CGI) le restent.')
    expect(detail).toContain('(BOI-TVA-DECLA-40-10-20, § 160)')
    expect(detail.endsWith(`${RESERVE_DES_RECETTES_TAXABLES} ${RESERVE_DE_LA_TRESORERIE} ${RESERVE_SANS_DEBUT}`)).toBe(true)
    expect(RESERVE_DES_RECETTES_TAXABLES).toContain('BOI-TVA-DECLA-40-10-10, § 230')
    expect(RESERVE_DES_RECETTES_TAXABLES).toMatch(/ventes facturées et les écritures libres n’y entrent pas : un dépassement peut se manquer/)
  })

  it('l’année précédente dite ; l’engagement sa réserve ; rien sans constat', () => {
    const precedente: JugementDesRecettesTaxables = {
      etat: 'jugee', seuils: 'ensemble', debutActivite: { etat: 'lu', date: '2019-01-01' }, seuilsPropres: false,
      constats: [{ nature: 'annee_precedente', annee: 2026, centimes: 8_600_000, seuil: 85_000 }],
    }
    expect(detailDesRecettesTaxables(precedente)).toBe(`Recettes taxables de 2025 : ${formatMoney(86_000)}, au-delà du seuil de ${formatMoney(85_000)} — `
      + 'la franchise ne s’applique plus à ces opérations depuis le 1er janvier 2026 (art. 293 B, I du CGI) ; les soins exonérés (art. 261, '
      + `4, 1° du CGI) le restent. ${RESERVE_DES_RECETTES_TAXABLES} ${RESERVE_DE_L_ENGAGEMENT}`)
    expect(detailDesRecettesTaxables({ ...precedente, constats: [] })).toBeUndefined()
    expect(detailDesRecettesTaxables({ etat: 'sans_objet' })).toBeUndefined()
    expect(nombreDeConstatsTaxables({ etat: 'illisible', motif: 'x' })).toBe(0)
  })
})

describe('l’écran des natures et la lecture de la Vue d’ensemble', () => {
  it('« taxable » : refusée le drapeau baissé, sur un statut illisible, hors d’un dossier exonéré ; offerte à un exonéré', () => {
    expect(refusDeLaNatureTaxable(STATUT_SANS_OBJET)).toBe(REFUS_TAXABLE_PAS_EN_BASE)
    expect(refusDeLaNatureTaxable({ etat: 'illisible', motif: 'refus' })).toBe(refusTaxableStatutIllisible('refus'))
    expect(refusDeLaNatureTaxable({ etat: 'lu', statut: 'exonere' })).toBeNull()
    for (const statut of ['franchise', 'redevable', null] as const) {
      expect(refusDeLaNatureTaxable({ etat: 'lu', statut })).toBe(REFUS_TAXABLE_HORS_D_UN_EXONERE)
      expect(noteDeLaNatureTaxable({ etat: 'lu', statut })).toMatch(/^Le dossier n’est pas exonéré de TVA/)
    }
    expect(noteDeLaNatureTaxable({ etat: 'lu', statut: 'exonere' })).toBeNull()
    expect(noteDeLaNatureTaxable(STATUT_SANS_OBJET)).toBeNull()
  })

  it('la Vue d’ensemble lit la franchise en franchise, comme hier ; d’un exonéré, les deux drapeaux levés seulement', () => {
    for (const [n, t] of [[false, false], [true, false], [false, true], [true, true]]) expect(franchiseALire('franchise', n, t)).toBe(true)
    expect(franchiseALire('exonere', true, true)).toBe(true)
    expect(franchiseALire('exonere', true, false)).toBe(false)
    expect(franchiseALire('exonere', false, true)).toBe(false)
    for (const statut of ['redevable', null] as const) expect(franchiseALire(statut, true, true)).toBe(false)
    const onglet = readFileSync(resolve(RACINE, 'src/pages/dossier/ChecklistTab.tsx'), 'utf8')
    expect(onglet).toContain('const luePourLaFranchise = franchiseALire(statutTva, NATURES_ET_SEUILS_PROPRES_PREVUS, NATURE_TAXABLE_PREVUE)')
    expect(onglet).toContain('!luePourLaFranchise ? Promise.resolve(null)')
    expect(onglet).toContain('[dossierId, ventesParLesFactures, modele.plan, luePourLaFranchise, modele.mode]')
  })
})

describe('la restauration', () => {
  it('refuse d’avance une nature « taxable » sans la migration, la compte ; la migration en base, rien', () => {
    const contenu = { natures_de_recette_pour_la_franchise: [{ nature: 'taxable' }, { nature: 'exoneree' }, { nature: 'taxable' }] }
    const [refus, ...autres] = refusDesNaturesTaxablesALaRestauration(contenu, false)
    expect(autres).toEqual([])
    expect(refus).toMatch(/^La sauvegarde porte 2 catégories de nature « taxable » \(TVACMP-Q1\)/)
    // Nommées par le libellé que la sauvegarde porte ; trois au plus, puis « et N autres ».
    const nommees = refusDesNaturesTaxablesALaRestauration({
      categories: [{ id: 'c1', libelle: 'Formations' }, { id: 'c2', libelle: 'Ventes' }, { id: 'c3', libelle: 'Expertises' }, { id: 'c4', libelle: 'Locations' }],
      natures_de_recette_pour_la_franchise: ['c1', 'c2', 'c3', 'c4', 'c9'].map((categorie_id) => ({ nature: 'taxable', categorie_id })),
    }, false)[0]
    expect(nommees).toContain('5 catégories de nature « taxable » (TVACMP-Q1) : « Formations », « Ventes », « Expertises » et 2 autres. La base')
    expect(refusDesNaturesTaxablesALaRestauration({ natures_de_recette_pour_la_franchise: [{ nature: 'taxable', categorie_id: 'c9' }] }, false)[0])
      .toContain(': une catégorie que la sauvegarde ne nomme pas (c9). La base')
    expect(refus).toContain('elle se refuse donc avant toute écriture')
    expect(refusDesNaturesTaxablesALaRestauration({ natures_de_recette_pour_la_franchise: [{ nature: 'taxable' }] }, false)[0])
      .toMatch(/^La sauvegarde porte 1 catégorie de nature « taxable »/)
    expect(refusDesNaturesTaxablesALaRestauration(contenu, true)).toEqual([])
    expect(refusDesNaturesTaxablesALaRestauration({ natures_de_recette_pour_la_franchise: [{ nature: 'exoneree' }] }, false)).toEqual([])
    expect(refusDesNaturesTaxablesALaRestauration({}, false)).toEqual([])
    const sauvegarde = readFileSync(resolve(RACINE, 'src/lib/sauvegardeDonnees.ts'), 'utf8')
    expect(sauvegarde).toContain('refus.push(...refusDesNaturesTaxablesALaRestauration(contenu, NATURE_TAXABLE_PREVUE))')
  })
})
