import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CATEGORIES_DU_GROUPE_III, DERNIERE_ANNEE_JUGEE, PREMIERE_ANNEE_JUGEE, deductionsDuMedecinConventionne,
  type CategorieDuGroupeIII, type DepotDeLa2035, type EntreeDesDeductions, type Secteur,
} from './deductionsDuMedecinConventionne'
import {
  CONTRAINTES_DES_DEDUCTIONS_DU_MEDECIN, DEDUCTIONS_DU_MEDECIN_PREVUES, DERNIERE_ANNEE_EN_BASE, HONORAIRES_MAXIMUM_EN_CENTIMES,
  PREMIERE_ANNEE_EN_BASE, REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN, VALEURS_DES_DEDUCTIONS_DU_MEDECIN,
} from './deductionsDuMedecinEnBase'

// LES DONNÉES DES DÉDUCTIONS DU MÉDECIN, EN BASE (conception 67, MEDS2, la préparée 31) : le drapeau, la pureté du module, ses
// mots confrontés au texte de la migration préparée et à son essai, et les colonnes et les bornes de la table confrontées au
// module de calcul. Ce que la base fait de la garde, l'essai le joue : supabase/essais/deductionsDuMedecin.sql.
const RACINE = process.cwd()
const NOM = 'deductions_du_medecin'
// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique (07/12/2026) : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261205010100_retour_${NOM}.sql`), 'utf8')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/deductionsDuMedecinEnBase.ts'), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/deductionsDuMedecin.sql'), 'utf8')
/** Un texte de l'application tel qu'une chaîne SQL l'écrit : l'apostrophe droite doublée. */
const enSql = (texte: string) => texte.replace(/'/g, "''")
const TABLE = MIGRATION.slice(MIGRATION.search(/create table public\.deductions_du_medecin \(/i), MIGRATION.search(/alter table public\.deductions_du_medecin enable/i))

// Chaque valeur des types du module, ni plus ni moins : le compilateur (`tsc -b`) refuse un oubli comme une valeur de trop.
const SECTEURS_DU_MODULE: Record<Secteur, true> = { secteur_1: true, secteur_2: true, non_conventionne: true }
const DEPOTS_DU_MODULE: Record<DepotDeLa2035, true> = { deposee_dans_le_delai: true, deposee_hors_delai: true, pas_encore_deposee: true }
const CATEGORIES_DU_MODULE: Record<CategorieDuGroupeIII, true> = {
  omnipraticien: true, specialiste_medical: true, chirurgien: true, electroradiologiste_qualifie: true,
}
/** Chaque colonne déclarée de la table, et l'entrée du module qu'elle nourrit ; les autres colonnes ne sont que la trace. */
const COLONNE_DU_MODULE: Record<string, keyof EntreeDesDeductions> = {
  secteur: 'secteur', categorie: 'categorie', option_2_pourcent: 'option2Pourcent',
  honoraires_conventionnels_centimes: 'honorairesConventionnelsCentimes', depot_de_la_2035: 'depot',
}
const COLONNES_DE_LA_TRACE = ['id', 'dossier_id', 'annee', 'option_2_pourcent_saisie_le', 'cree_par', 'cree_le', 'modifiee_le']

/** Une entrée complète que le module accepte. */
const entree = (e: Partial<EntreeDesDeductions> = {}): EntreeDesDeductions => ({
  annee: 2025, secteur: 'secteur_1', regime: 'declaration_controlee', exercice: 'individuel', depot: 'deposee_dans_le_delai',
  categorie: 'omnipraticien', option2Pourcent: true, fraisCouvertsEnChargesCentimes: 0, recettesBrutesCentimes: 10_000_000,
  honorairesConventionnelsCentimes: 2_500_000, ...e,
})
const refusDe = (e: EntreeDesDeductions): string[] => {
  const r = deductionsDuMedecinConventionne(e)
  return r.ok ? [] : r.refus
}

describe('les données des déductions du médecin, en base : le drapeau', () => {
  it('se lève avec la migration dans l’export (07/12/2026), qui n’est plus préparée ; son retour et son essai restent', () => {
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(f))
    expect(DEDUCTIONS_DU_MEDECIN_PREVUES).toBe(exportee)
    expect(DEDUCTIONS_DU_MEDECIN_PREVUES).toBe(true)
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(/^supabase\/schema\//)
    expect(RETOUR).toMatch(/drop table public\.deductions_du_medecin;/i)
    expect(RETOUR).toMatch(/drop function public\.garder_deductions_du_medecin\(\);/i)
    expect(existsSync(resolve(RACINE, 'supabase/essais/deductionsDuMedecin.sql'))).toBe(true)
  })

  it('le module n’importe rien, et ne sort nulle part', () => {
    const code = MODULE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    expect(code).not.toMatch(/^import\b/m)
    expect(code).not.toMatch(/supabase|\bfetch\s*\(|\bconsole\s*\.|\bDate\b|localStorage|\bimport\s*\(/)
  })
})

describe('les données des déductions du médecin, en base : les mots de la garde', () => {
  const garde = MIGRATION.slice(MIGRATION.search(/create function public\.garder_deductions_du_medecin\(\)/i),
    MIGRATION.search(/create trigger deductions_du_medecin_garde/i))
  const refusDeLaGarde = [...garde.matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1])

  it('chaque refus de la garde est redit mot pour mot, et rien d’autre', () => {
    expect(garde.length).toBeGreaterThan(1000)
    expect(refusDeLaGarde.length).toBe(4)
    expect([...refusDeLaGarde].sort()).toEqual(Object.values(REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN).map(enSql).sort())
  })

  it('chaque refus est éprouvé par l’essai, sous ses mots (l’exercice figé lu sous « L’exercice 2025 est validé »)', () => {
    for (const mot of Object.values(REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN)) {
      const attendu = enSql(mot).replace('%', "L''exercice 2025 est validé")
      const sansSuite = attendu.replace(/ : retirez-les.*$/, '')
      expect(ESSAI.includes(attendu) || ESSAI.includes(sansSuite), mot).toBe(true)
    }
  })
})

describe('les données des déductions du médecin, en base : les colonnes et les contraintes de ligne', () => {
  it('chaque contrainte nommée de la table est au module, et éprouvée par l’essai sous son nom', () => {
    const nommees = [...TABLE.matchAll(/constraint (\w+) (?:check|unique)\b/g)].map((m) => m[1])
    expect(nommees.length).toBe(6)
    expect([...nommees].sort()).toEqual([...CONTRAINTES_DES_DEDUCTIONS_DU_MEDECIN].sort())
    for (const c of CONTRAINTES_DES_DEDUCTIONS_DU_MEDECIN) expect(ESSAI.includes(`constraint "${c}"`), c).toBe(true)
  })

  it('aucune colonne que le module ne lit pas, hors de la trace : chacune nourrit une entrée du module', () => {
    const colonnes = [...TABLE.matchAll(/^ {2}([a-z_0-9]+) (?:uuid|integer|text|boolean|timestamptz|bigint)\b/gm)].map((m) => m[1])
    expect(colonnes.length).toBe(12)
    expect(colonnes.filter((c) => !COLONNES_DE_LA_TRACE.includes(c)).sort()).toEqual(Object.keys(COLONNE_DU_MODULE).sort())
    // Le module ne garde pas d'autre valeur déclarée que celles-ci, le régime, le mode d'exercice et les deux montants qu'il
    // reçoit calculés (les frais couverts en charges, MEDS3 ; les recettes brutes, MEDS1-Q2) : la migration dit pourquoi.
    const lues = new Set(Object.values(COLONNE_DU_MODULE))
    const autres = (Object.keys(entree()) as (keyof EntreeDesDeductions)[]).filter((k) => !lues.has(k)).sort()
    expect(autres).toEqual(['annee', 'exercice', 'fraisCouvertsEnChargesCentimes', 'recettesBrutesCentimes', 'regime'])
    for (const mot of ['le régime', 'le mode d\'exercice', 'les frais que couvrent les 2 %', 'les recettes'])
      expect(MIGRATION, mot).toContain(mot)
  })

  it('les listes de la table sont celles du module, ni plus ni moins, et le module accepte chacune de leurs valeurs', () => {
    const liste = (colonne: string) => {
      const m = TABLE.match(new RegExp(`${colonne} = any \\(array\\[([^\\]]*)\\]\\)`))
      return (m?.[1] ?? '').split(',').map((v) => v.trim().replace(/^'|'$/g, ''))
    }
    expect(liste('secteur')).toEqual([...VALEURS_DES_DEDUCTIONS_DU_MEDECIN.secteur])
    expect(liste('categorie')).toEqual([...VALEURS_DES_DEDUCTIONS_DU_MEDECIN.categorie])
    expect(liste('depot_de_la_2035')).toEqual([...VALEURS_DES_DEDUCTIONS_DU_MEDECIN.depot_de_la_2035])
    expect([...VALEURS_DES_DEDUCTIONS_DU_MEDECIN.secteur].sort()).toEqual(Object.keys(SECTEURS_DU_MODULE).sort())
    expect([...VALEURS_DES_DEDUCTIONS_DU_MEDECIN.depot_de_la_2035].sort()).toEqual(Object.keys(DEPOTS_DU_MODULE).sort())
    expect([...VALEURS_DES_DEDUCTIONS_DU_MEDECIN.categorie].sort()).toEqual(Object.keys(CATEGORIES_DU_MODULE).sort())
    expect([...VALEURS_DES_DEDUCTIONS_DU_MEDECIN.categorie]).toEqual([...CATEGORIES_DU_GROUPE_III])
    for (const secteur of VALEURS_DES_DEDUCTIONS_DU_MEDECIN.secteur) expect(refusDe(entree({ secteur })), secteur).toEqual([])
    for (const categorie of VALEURS_DES_DEDUCTIONS_DU_MEDECIN.categorie) expect(refusDe(entree({ categorie })), categorie).toEqual([])
    for (const depot of VALEURS_DES_DEDUCTIONS_DU_MEDECIN.depot_de_la_2035) expect(refusDe(entree({ depot })), depot).toEqual([])
    // Et le module refuse, sous ses mots, ce que la table refuse (un biologiste, BOI-BNC-SECT-40, § 200).
    expect(refusDe(entree({ categorie: 'biologiste' as CategorieDuGroupeIII }))).toEqual(['la catégorie du médecin au barème du groupe III manque'])
  })

  it('les bornes de l’année et du montant sont celles du module de calcul et des saisies de la 2035', () => {
    expect(TABLE).toContain(`annee between ${PREMIERE_ANNEE_EN_BASE} and ${DERNIERE_ANNEE_EN_BASE}`)
    expect(PREMIERE_ANNEE_EN_BASE).toBe(PREMIERE_ANNEE_JUGEE)
    expect(DERNIERE_ANNEE_EN_BASE).toBeGreaterThanOrEqual(DERNIERE_ANNEE_JUGEE)
    expect(refusDe(entree({ annee: PREMIERE_ANNEE_EN_BASE }))).toEqual([])
    expect(refusDe(entree({ annee: PREMIERE_ANNEE_EN_BASE - 1 }))[0]).toMatch(/n’est pas jugée/)
    expect(TABLE).toContain(`honoraires_conventionnels_centimes between 0 and ${HONORAIRES_MAXIMUM_EN_CENTIMES}`)
    expect(Number.isSafeInteger(HONORAIRES_MAXIMUM_EN_CENTIMES)).toBe(true)
    expect(refusDe(entree({ honorairesConventionnelsCentimes: HONORAIRES_MAXIMUM_EN_CENTIMES }))).toEqual([])
    const saisies2035 = readFileSync(resolve(RACINE, 'supabase/schema/20261107172059_saisies_2035.sql'), 'utf8')
    expect(saisies2035).toContain(`centimes >= 0 and centimes <= ${HONORAIRES_MAXIMUM_EN_CENTIMES}`)
  })

  it('aucune branche client : une seule policy permissive, au cabinet du dossier', () => {
    // La restrictive `deux_facteurs` posée sous condition (deuxFacteursDesTablesNeuves.test.ts) n'ouvre rien : elle resserre.
    const toutes = [...MIGRATION.matchAll(/create policy (\w+) on public\.deductions_du_medecin\b([^;]*)/gi)]
    expect(toutes.filter((p) => p[1] === 'deux_facteurs').every((p) => /^ as restrictive /.test(p[2]))).toBe(true)
    const policies = toutes.filter((p) => p[1] !== 'deux_facteurs')
    expect(policies.map((p) => p[1])).toEqual(['deductions_du_medecin_cabinet'])
    expect(policies[0][2]).toMatch(/for all to authenticated using \(public\.admin_du_dossier\(dossier_id\)\) with check \(public\.admin_du_dossier\(dossier_id\)\)/)
    expect(MIGRATION).not.toMatch(/client_du_dossier|droits_sur_le_dossier|gere_les_ventes|gere_la_banque/)
  })
})
