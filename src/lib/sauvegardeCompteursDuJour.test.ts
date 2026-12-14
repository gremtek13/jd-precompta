import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ENVOIS_RESERVES_EN_BASE, TABLES_DES_ENVOIS_DU_JOUR } from './envoisReserves'
import { PAGES_LUES_A_LA_RECEPTION_EN_BASE, TABLES_DES_PAGES_DU_JOUR } from './pagesLuesALaReception'
import {
  auPlanAujourdHui,
  auPlanDesEnvoisDuJour,
  auPlanDesPagesDuJour,
  CHEMINS_DOSSIER,
  CHEMINS_DOSSIER_PREVUS,
  CLES_PRIMAIRES,
  CLES_PRIMAIRES_PREVUES,
  ORDRE_RESTAURATION,
  ORDRE_RESTAURATION_PREVU,
  RELATIONS,
  RELATIONS_PREVUES,
  TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES,
} from './sauvegarde'

// LES DEUX COMPTEURS DU JOUR AU PLAN DE SAUVEGARDE (MAIL-PLAFOND-Q1, `envois_reserves_et_issue_inconnue`, en production, 321 ;
// EXTRACT-PAGES-Q1, `pages_lues_a_la_reception`, en production, 322). Deux tables que les fonctions écrivent seules sous la clé du
// service, sans policy ni droit d'API, comme les deux journaux de 282 : HORS de l'export d'un dossier (`acces: 'cabinet'`, que la
// restauration saute). Chacune sous le drapeau de sa migration, levé avec son rangement dans l'export (14/12/2026) : baissé, le
// plan ne la nommait pas, car la lire avant sa migration aurait fait échouer toute sauvegarde ; c'est l'état de son retour.
// restauration.sql les met au plan de l'essai quand elles y sont (restaurationEssai.test.ts confronte ses deux blocs au plan prévu).

const COMPTEURS = [
  {
    table: 'envois_du_jour', tables: TABLES_DES_ENVOIS_DU_JOUR, enBase: ENVOIS_RESERVES_EN_BASE, auPlan: auPlanDesEnvoisDuJour,
    migration: 'supabase/schema/20261214161347_envois_reserves_et_issue_inconnue.sql',
  },
  {
    table: 'pages_du_jour', tables: TABLES_DES_PAGES_DU_JOUR, enBase: PAGES_LUES_A_LA_RECEPTION_EN_BASE, auPlan: auPlanDesPagesDuJour,
    migration: 'supabase/schema/20261214161447_pages_lues_a_la_reception.sql',
  },
] as const

describe('le filtre du plan, côté compteurs du jour', () => {
  for (const c of COMPTEURS) {
    it(`${c.table} n’est au plan que sa migration en base ; toute autre l’est toujours`, () => {
      expect(c.tables).toEqual([c.table])
      expect(c.auPlan(c.table, false)).toBe(false)
      expect(c.auPlan(c.table, true)).toBe(true)
      for (const table of ['dossiers', 'receptions_reservees', 'emails_envoyes', 'envois_du_jour', 'pages_du_jour']) {
        if (table !== c.table) expect(c.auPlan(table, false), table).toBe(true)
      }
      // Levé avec le rangement de la migration dans l'export : la production a la table (321, 322).
      expect(c.enBase).toBe(true)
      expect(auPlanAujourdHui(c.table)).toBe(c.enBase)
    })

    it(`${c.table} : le plan du jour ne la nomme nulle part tant que sa migration n’est pas en base`, () => {
      const nommees = new Set([
        ...RELATIONS.flatMap((r) => [r.enfant, r.parent]), ...ORDRE_RESTAURATION, ...Object.keys(CHEMINS_DOSSIER), ...Object.keys(CLES_PRIMAIRES),
      ])
      expect(nommees.has(c.table)).toBe(c.enBase)
    })
  }
})

describe('le plan prévu, compteurs du jour compris', () => {
  it('deux tables du cabinet : juste après les deux journaux de 282, hors de l’export d’un dossier, leur clé, leur relation, aucune vague', () => {
    const rang = ORDRE_RESTAURATION_PREVU.indexOf('receptions_reservees')
    expect(ORDRE_RESTAURATION_PREVU.slice(rang - 1, rang + 3))
      .toEqual(['lectures_directes_d_extract_piece', 'receptions_reservees', 'envois_du_jour', 'pages_du_jour'])
    expect(ORDRE_RESTAURATION_PREVU.indexOf('dossiers')).toBeLessThan(rang)
    for (const c of COMPTEURS) {
      expect(CHEMINS_DOSSIER_PREVUS[c.table], c.table).toEqual({ acces: 'cabinet' })
      expect(CLES_PRIMAIRES_PREVUES[c.table], c.table).toEqual(['dossier_id', 'jour'])
      expect(RELATIONS_PREVUES.filter((r) => r.enfant === c.table || r.parent === c.table), c.table).toEqual([
        { enfant: c.table, parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
      ])
      expect(TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES.some((a) => a.table === c.table), c.table).toBe(false)
    }
  })

  for (const c of COMPTEURS) {
    it(`${c.table} : le plan redit la migration — le dossier en cascade, la clé (dossier, jour), aucune autre clé étrangère`, () => {
      const texte = readFileSync(new URL(`../../${c.migration}`, import.meta.url), 'utf8')
      const corps = new RegExp(`create table public\\.${c.table} \\(([\\s\\S]*?)\\n\\);`, 'i').exec(texte)?.[1] ?? ''
      expect(corps).toMatch(/dossier_id uuid not null references public\.dossiers \(id\) on delete cascade,/)
      expect(corps).toContain(`constraint ${c.table}_pkey primary key (dossier_id, jour)`)
      expect([...corps.matchAll(/references public\.(\w+)/g)].map((m) => m[1])).toEqual(['dossiers'])
      // Aucune policy permissive, aucun droit d'API : rien qu'une session lirait ; la seule policy est la restrictive des deux facteurs.
      expect(texte).toContain(`revoke all on public.${c.table} from anon, authenticated;`)
      const policies = [...texte.matchAll(new RegExp(`create policy (\\w+) on public\\.${c.table} ([^']*)`, 'gi'))].map((m) => `${m[1]} ${m[2].trim()}`)
      expect(policies).toEqual(['deux_facteurs as restrictive for all to authenticated'])
    })
  }
})
