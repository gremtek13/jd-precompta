import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  REFUS_SIGNE_ET_CHRONOLOGIE, SIGNE_ET_CHRONOLOGIE_PREVUE, chronologieDuDossierAvantLeClic, plusRecenteDuDossier,
  refusDeLaChronologieDuDossier,
} from './signeEtChronologieALaValidation'
import { REFUS_DU_TOTAL_NEGATIF, type FactureDeLaSerie } from './validationDeLaFacture'

// FACT2-Q3 ET FACT2-Q4 (02/12/2026) : la migration PRÉPARÉE `signe_et_chronologie_a_la_validation` refuse, à la validation,
// une facture au TTC négatif (tout auteur), puis une date d'avant la plus récente du dossier (le client « Ventes »). Ses mots
// confrontés à ceux du module, son tri à celui de l'écran ; le drapeau, baissé tant que la migration n'est pas dans l'export.

const RACINE = new URL('../../', import.meta.url)
const MIGRATION = readFileSync(
  new URL('supabase/preparees/20261202160000_signe_et_chronologie_a_la_validation.sql', RACINE), 'utf8')
const CORPS = MIGRATION.slice(MIGRATION.search(/create\s+function\s+public\.garder_signe_et_chronologie_a_la_validation/i))
const MESSAGES = [...CORPS.slice(0, CORPS.indexOf('\n$$;')).matchAll(/raise exception '((?:[^']|'')*)'/g)]
  .map((m) => m[1].replace(/''/g, "'"))

const f = (numero: string | null, date_emission: string, statut: FactureDeLaSerie['statut'] = 'validee'): FactureDeLaSerie =>
  ({ numero, date_emission, statut })

describe('les mots de la base sont ceux du module, dans son ordre', () => {
  it('deux refus, en 22023, le premier celui de l’écran', () => {
    expect(MESSAGES).toHaveLength(2)
    expect(MESSAGES).toEqual(REFUS_SIGNE_ET_CHRONOLOGIE.map((r) => r.modele))
    expect(REFUS_SIGNE_ET_CHRONOLOGIE[0].modele).toBe(REFUS_DU_TOTAL_NEGATIF)
    expect((CORPS.match(/using errcode = '22023'/g) ?? []).length).toBe(2)
    for (const r of REFUS_SIGNE_ET_CHRONOLOGIE) expect(r.code).toBe('22023')
    expect(MESSAGES[1].split('%').length - 1).toBe(4)
  })

  it('le total ne juge qu’une facture, strictement négative ; la chronologie, le client « Ventes » qui n’est pas du cabinet', () => {
    expect(CORPS).toMatch(/if new\.type = 'facture' and new\.montant_ttc < 0 then/)
    expect(CORPS).toMatch(/if not public\.admin_du_dossier\(new\.dossier_id\) and public\.client_du_dossier\(new\.dossier_id, 'ventes'\) then/)
    expect(CORPS).toMatch(/f\.id <> new\.id and f\.statut = 'validee'\s+order by f\.date_emission desc, f\.numero collate "C" desc/)
    expect(CORPS).toMatch(/if new\.date_emission < v_date then/)
    expect(MIGRATION).toMatch(/when \(new\.statut = 'validee' and old\.statut is distinct from 'validee'\)/)
  })
})

describe('plusRecenteDuDossier : la base la lit ainsi', () => {
  it('la plus tardive des dates, puis le plus grand numéro en ordre binaire ; ni brouillon ni reprise', () => {
    expect(plusRecenteDuDossier([])).toBeNull()
    expect(plusRecenteDuDossier([f(null, '2026-05-01', 'brouillon'), f('X2026-0009', '2026-06-01', 'importee')])).toBeNull()
    expect(plusRecenteDuDossier([f('F2026-0002', '2026-03-01'), f('M2026-0001', '2026-04-01'), f('A2026-0001', '2026-02-01')]))
      .toEqual({ numero: 'M2026-0001', date: '2026-04-01' })
    // Le même jour : « M » passe après « F » en ordre binaire ; une minuscule après toute capitale.
    expect(plusRecenteDuDossier([f('M2026-0001', '2026-04-01'), f('F2026-0007', '2026-04-01')])?.numero).toBe('M2026-0001')
    expect(plusRecenteDuDossier([f('a-1', '2026-04-01'), f('Z-1', '2026-04-01')])?.numero).toBe('a-1')
  })
})

describe('refusDeLaChronologieDuDossier', () => {
  const factures = [f('F2026-0001', '2026-03-02'), f('M2026-0001', '2026-03-04'), f(null, '2026-03-09', 'brouillon')]

  it('le client, d’avant la plus récente : refusé sous les mots de la base', () => {
    expect(refusDeLaChronologieDuDossier({ espace: 'client', dateEmission: '2026-03-03', factures })).toEqual({
      cle: 'date_avant_la_derniere_du_dossier', code: '22023',
      message: "La date d'émission, le 03/03/2026, précède celle de M2026-0001 (le 04/03/2026), la plus récente des factures et "
        + "des avoirs validés du dossier, toutes séries confondues : depuis l'espace client, rien ne se date d'avant ce qui est "
        + "déjà validé. Une date du 04/03/2026 ou d'après se valide.",
    })
  })

  it('le même jour passe ; le cabinet n’est pas jugé ; une liste non lue ou une date illisible se taisent', () => {
    expect(refusDeLaChronologieDuDossier({ espace: 'client', dateEmission: '2026-03-04', factures })).toBeNull()
    expect(refusDeLaChronologieDuDossier({ espace: 'client', dateEmission: '2026-03-05', factures })).toBeNull()
    expect(refusDeLaChronologieDuDossier({ espace: 'cabinet', dateEmission: '2026-01-01', factures })).toBeNull()
    expect(refusDeLaChronologieDuDossier({ espace: 'client', dateEmission: '2026-01-01', factures: null })).toBeNull()
    expect(refusDeLaChronologieDuDossier({ espace: 'client', dateEmission: '03/03/2026', factures })).toBeNull()
    expect(refusDeLaChronologieDuDossier({ espace: 'client', dateEmission: '2026-01-01', factures: [] })).toBeNull()
  })

  it('le drapeau : baissé, l’écran se tait ; levé, il dit le refus', () => {
    const d = { espace: 'client' as const, dateEmission: '2026-03-03', factures }
    expect(chronologieDuDossierAvantLeClic(d)).toBe(SIGNE_ET_CHRONOLOGIE_PREVUE ? refusDeLaChronologieDuDossier(d) : null)
    expect(chronologieDuDossierAvantLeClic(d, false)).toBeNull()
    expect(chronologieDuDossierAvantLeClic(d, true)?.cle).toBe('date_avant_la_derniere_du_dossier')
  })
})

describe('le drapeau suit l’export', () => {
  it('baissé tant que la migration n’est pas dans supabase/schema, levé quand elle y entre', () => {
    const exportees = readdirSync(new URL('supabase/schema/', RACINE)).filter((n) => n.endsWith('_signe_et_chronologie_a_la_validation.sql'))
    expect(existsSync(new URL('supabase/schema/', RACINE))).toBe(true)
    expect(SIGNE_ET_CHRONOLOGIE_PREVUE).toBe(exportees.length === 1)
  })
})
