import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DENOMINATEUR_MAXIMUM, PREMIERE_IMMATRICULATION_WLTP } from './plafondDuVehicule'
import {
  CONTRAINTES_DES_VEHICULES_AU_REEL, LONGUEUR_MAXIMALE_DU_LIBELLE, REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL,
  VEHICULES_AU_REEL_PREVUS, REFUS_DU_BAREME_SOUS_LES_FRAIS_REELS } from './vehiculesAuReelEnBase'

// LE VÉHICULE DE TOURISME AUX FRAIS RÉELS, EN BASE (conception 65, la préparée 28) : le drapeau, la pureté du module, ses mots
// confrontés au texte de la migration préparée et à son essai, et les bornes de la table confrontées au module de calcul. Ce que
// la base fait de la garde, l'essai le joue : supabase/essais/vehiculesAuReel.sql.
const RACINE = process.cwd()
const NOM = 'vehicules_au_reel'
// Les deux migrations vivent dans `supabase/preparees/` tant qu'elles ne sont pas appliquées, puis dans l'export sous la version de
// leur ligne d'historique (VEHPLAF7-migration (A), 08/12/2026) : on les cherche aux deux endroits, et chacune n'est qu'à un.
const trouver = (nom: string) => ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const LA_MIGRATION = trouver(NOM)
const LE_REFUS_INVERSE = trouver('bareme_hors_des_vehicules_au_reel')
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261204232900_retour_${NOM}.sql`), 'utf8')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/vehiculesAuReelEnBase.ts'), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/vehiculesAuReel.sql'), 'utf8')
/** Un texte de l'application tel qu'une chaîne SQL l'écrit : l'apostrophe droite doublée. */
const enSql = (texte: string) => texte.replace(/'/g, "''")
const TABLE = MIGRATION.slice(MIGRATION.search(/create table public\.vehicules_au_reel \(/i), MIGRATION.search(/create index vehicules_au_reel_dossier/i))

describe('le véhicule aux frais réels, en base : le drapeau', () => {
  it('se lève avec les deux migrations dans l’export (08/12/2026), qui ne sont plus préparées ; leurs retours et l’essai restent', () => {
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(f))
    expect(VEHICULES_AU_REEL_PREVUS).toBe(exportee)
    expect(VEHICULES_AU_REEL_PREVUS).toBe(true)
    for (const m of [LA_MIGRATION, LE_REFUS_INVERSE]) {
      expect(m).toHaveLength(1)
      expect(m[0]).toMatch(/^supabase\/schema\//)
    }
    // Le refus inverse suit la table qu'il lit : rangé après elle.
    expect(LE_REFUS_INVERSE[0].slice(16, 30) > LA_MIGRATION[0].slice(16, 30)).toBe(true)
    expect(existsSync(resolve(RACINE, 'supabase/preparees/retour/20261207170100_retour_bareme_hors_des_vehicules_au_reel.sql'))).toBe(true)
    expect(RETOUR).toMatch(/drop table public\.vehicules_au_reel;/i)
    expect(RETOUR).toMatch(/drop function public\.garder_vehicules_au_reel\(\);/i)
    expect(existsSync(resolve(RACINE, 'supabase/essais/vehiculesAuReel.sql'))).toBe(true)
  })

  it('le module n’importe rien, et ne sort nulle part', () => {
    const code = MODULE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    expect(code).not.toMatch(/^import\b/m)
    expect(code).not.toMatch(/supabase|\bfetch\s*\(|\bconsole\s*\.|\bDate\b|localStorage|\bimport\s*\(/)
  })
})

describe('le véhicule aux frais réels, en base : les mots de la garde', () => {
  const garde = MIGRATION.slice(MIGRATION.search(/create function public\.garder_vehicules_au_reel\(\)/i),
    MIGRATION.search(/create trigger vehicules_au_reel_garde/i))
  const refusDeLaGarde = [...garde.matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1])

  it('chaque refus de la garde est redit mot pour mot, et rien d’autre', () => {
    expect(garde.length).toBeGreaterThan(1000)
    expect(refusDeLaGarde.length).toBe(7)
    expect([...refusDeLaGarde].sort()).toEqual(Object.values(REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL).map(enSql).sort())
  })

  it('chaque refus est éprouvé par l’essai, sous ses mots (l’exercice figé lu sous « L’exercice 2025 est validé »)', () => {
    for (const mot of Object.values(REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL)) {
      const attendu = enSql(mot).replace('%', "L''exercice 2025 est validé")
      const sansSuite = attendu.replace(/ : retirez-la.*$/, '')
      expect(ESSAI.includes(attendu) || ESSAI.includes(sansSuite), mot).toBe(true)
    }
  })
})

describe('le véhicule aux frais réels, en base : les contraintes de ligne', () => {
  it('chaque contrainte nommée de la table est au module, et éprouvée par l’essai sous son nom', () => {
    const nommees = [...TABLE.matchAll(/constraint (\w+) (?:check|unique)\b/g)].map((m) => m[1])
    expect(nommees.length).toBe(14)
    expect([...nommees].sort()).toEqual([...CONTRAINTES_DES_VEHICULES_AU_REEL].sort())
    for (const c of CONTRAINTES_DES_VEHICULES_AU_REEL) expect(ESSAI.includes(`constraint "${c}"`), c).toBe(true)
  })

  it('les bornes de la table sont celles du module de calcul (la fraction, la norme, le genre, le libellé)', () => {
    expect(TABLE).toContain(`part_pro_denominateur <= ${DENOMINATEUR_MAXIMUM}`)
    expect(TABLE).toContain(`premiere_mise_en_circulation >= date '${PREMIERE_IMMATRICULATION_WLTP}'`)
    expect(TABLE).toContain("genre = any (array['voiture_particuliere', 'hors_du_plafond'])")
    expect(TABLE).toContain("norme_co2 = any (array['wltp', 'nedc'])")
    expect(TABLE).toContain(`char_length(libelle) between 1 and ${LONGUEUR_MAXIMALE_DU_LIBELLE}`)
  })

  it('aucune branche client : une seule policy permissive, au cabinet du dossier', () => {
    // La restrictive `deux_facteurs` posée sous condition (deuxFacteursDesTablesNeuves.test.ts) n'ouvre rien : elle resserre.
    const toutes = [...MIGRATION.matchAll(/create policy (\w+) on public\.vehicules_au_reel\b([^;]*)/gi)]
    expect(toutes.filter((p) => p[1] === 'deux_facteurs').every((p) => /^ as restrictive /.test(p[2]))).toBe(true)
    const policies = toutes.filter((p) => p[1] !== 'deux_facteurs')
    expect(policies.map((p) => p[1])).toEqual(['vehicules_au_reel_cabinet'])
    expect(policies[0][2]).toMatch(/for all to authenticated using \(public\.admin_du_dossier\(dossier_id\)\) with check \(public\.admin_du_dossier\(dossier_id\)\)/)
    expect(MIGRATION).not.toMatch(/client_du_dossier|droits_sur_le_dossier|gere_les_ventes|gere_la_banque/)
  })
})

describe('le refus inverse de la préparée 35 (VEHPLAF-Q7 (A))', () => {
  it('se dit mot pour mot, sous le code 23514', () => {
    const texte = readFileSync(resolve(RACINE, LE_REFUS_INVERSE[0]), 'utf8')
    expect(texte).toContain(`raise exception '${REFUS_DU_BAREME_SOUS_LES_FRAIS_REELS.replaceAll("'", "''")}' using errcode = '23514'`)
  })
})
