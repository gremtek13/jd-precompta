import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE, CONFIRMATION_DE_L_ADRESSE, ETATS_DE_L_ADRESSE_DE_REPONSE, REFUS_CONFIRMATION_ADRESSE, adresseEnVigueur, etatDeLAdresse,
  pastilleDeLAdresse, phraseDeLAdresseProposee, refusDeConfirmerLAdresse, type VersionDeLAdresse,
} from './adresseDeReponseConfirmee'
import { jourEtHeureAParis } from './parametresFacturation'

// MAIL-REPONSE-Q2 (C) : le module confronté au texte de la préparée 66 (`adresse_de_reponse_confirmee`) et à send-email, puis ses
// règles jouées sur des chaînes de versions fictives — celles de l'essai de la base (supabase/essais/adresseDeReponseConfirmee.sql).

const RACINE = new URL('../../', import.meta.url)
const lire = (chemin: string) => readFileSync(new URL(chemin, RACINE), 'utf8')
const MIGRATION = lire('supabase/preparees/20261220141700_adresse_de_reponse_confirmee.sql')
const RETOUR = lire('supabase/preparees/retour/20261220141800_retour_adresse_de_reponse_confirmee.sql')
const SEND_EMAIL = lire('supabase/functions/send-email/index.ts')

/** Le corps d'une fonction de la migration, de son `create` à la fin de son corps. */
function corps(debut: string): string {
  const i = MIGRATION.indexOf(debut)
  expect(i, debut).toBeGreaterThan(0)
  return MIGRATION.slice(i, MIGRATION.indexOf('$function$;', i))
}

describe('confronté à la préparée 66', () => {
  it('les refus de la confirmation, mot pour mot, dans l’ordre du texte et sous leur code', () => {
    const texte = corps('create function public.confirmer_adresse_de_reponse(')
    const leves = [...texte.matchAll(/raise exception '((?:[^']|'')*)'(?:,[^;]*?)? using errcode = '([0-9A-Z]{5})'/g)]
      .map((m) => ({ modele: m[1].replace(/''/g, "'"), code: m[2] }))
    expect(leves).toEqual(REFUS_CONFIRMATION_ADRESSE.map((r) => ({ modele: r.modele, code: r.code })))
    expect(REFUS_CONFIRMATION_ADRESSE.map((r) => r.rang)).toEqual([1, 2, 3, 4, 5])
  })

  it('les deux états, ceux de la contrainte de la table', () => {
    expect(MIGRATION).toContain(`check (adresse_de_reponse_etat in (${ETATS_DE_L_ADRESSE_DE_REPONSE.map((e) => `'${e}'`).join(', ')}))`)
  })

  it('la lecture en vigueur remonte la chaîne tant que la version est proposée, comme le module', () => {
    expect(MIGRATION).toContain("where c.adresse_de_reponse_etat = 'proposee' and c.rang < 100000")
    expect(MIGRATION).toContain("where c.adresse_de_reponse_etat is distinct from 'proposee'")
    expect(MIGRATION).toContain("when p.adresse_de_reponse_etat = 'proposee' and p.adresse_de_reponse_posee_par = p_expediteur then p.adresse_de_reponse")
  })

  it('aucun échappement que les outils décoderaient, ni dans la migration ni dans son retour', () => {
    for (const t of [MIGRATION, RETOUR]) expect(t).not.toMatch(/\\u[0-9a-fA-F]{4}/)
  })

  it('le drapeau redit la constante de send-email : baissés ensemble, levés ensemble', () => {
    expect(SEND_EMAIL).toContain(`\nconst ADRESSE_DE_REPONSE_CONFIRMEE_EN_BASE = ${ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE}\n`)
    expect(ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE).toBe(false)
  })
})

// ── Les règles, sur des chaînes fictives ──────────────────────────────────────────────────────────────────────────────
const D = 'd1'
const version = (o: Partial<VersionDeLAdresse> & { id: string }): VersionDeLAdresse => ({
  dossier_id: D, remplace_id: null, cree_le: '2027-10-01T09:00:00Z', logo_chemin: null, logo_sha256: null,
  adresse_de_reponse: null, adresse_de_reponse_etat: null, ...o,
})
const V1 = version({ id: 'v1', adresse_de_reponse: 'cabinet@example.test', adresse_de_reponse_etat: 'confirmee' })
const V2 = version({ id: 'v2', remplace_id: 'v1', cree_le: '2027-11-02T09:00:00Z', adresse_de_reponse: 'praticien@example.test', adresse_de_reponse_etat: 'proposee' })
const V3 = version({ id: 'v3', remplace_id: 'v2', cree_le: '2027-11-03T09:00:00Z', adresse_de_reponse: 'praticien@example.test', adresse_de_reponse_etat: 'proposee' })

describe('l’état d’une version', () => {
  it('proposée, confirmée, aucun sans adresse ; « non lu » sans les colonnes, ou une adresse sans état', () => {
    expect(etatDeLAdresse(V1)).toBe('confirmee')
    expect(etatDeLAdresse(V2)).toBe('proposee')
    expect(etatDeLAdresse(version({ id: 'x' }))).toBeNull()
    expect(etatDeLAdresse({ ...V1, adresse_de_reponse_etat: undefined })).toBe('non lu')
    expect(etatDeLAdresse({ ...V1, adresse_de_reponse: undefined })).toBe('non lu')
    expect(etatDeLAdresse({ ...V1, adresse_de_reponse_etat: null })).toBe('non lu')
    expect(pastilleDeLAdresse(V2)).toBe('Proposée')
    expect(pastilleDeLAdresse(V1)).toBeNull()
  })
})

describe('l’adresse en vigueur (la règle d’adresse_de_reponse_du_dossier)', () => {
  it('la confirmée d’avant, par-dessus deux proposées ; la courante confirmée ; aucune version, aucune', () => {
    expect(adresseEnVigueur([V1, V2, V3], D)).toBe('cabinet@example.test')
    expect(adresseEnVigueur([V1], D)).toBe('cabinet@example.test')
    expect(adresseEnVigueur([], D)).toBeNull()
  })

  it('une chaîne toute proposée n’en a aucune ; une adresse retirée non plus', () => {
    expect(adresseEnVigueur([{ ...V2, remplace_id: null }], D)).toBeNull()
    const retiree = version({ id: 'v4', remplace_id: 'v3', cree_le: '2027-11-04T09:00:00Z' })
    expect(adresseEnVigueur([V1, V2, V3, retiree], D)).toBeNull()
  })

  it('rompue ou non lue : rien ne se dit', () => {
    expect(adresseEnVigueur([V1, V2, { ...V3, remplace_id: 'v1' }], D)).toBe('rompue')
    expect(adresseEnVigueur([V1, { ...V2, adresse_de_reponse_etat: undefined }], D)).toBe('non lue')
  })

  it('la phrase nomme l’adresse en vigueur, ou l’adresse de qui envoie ; rien sur une adresse confirmée', () => {
    expect(phraseDeLAdresseProposee([V1, V2], D, V2)).toBe(
      'Proposée : elle ne vaut que pour les e-mails du compte qui l’a posée, tant que le cabinet ne l’a pas confirmée. '
      + 'Les factures, les devis et les relances de factures des autres comptes répondent en attendant à cabinet@example.test.')
    expect(phraseDeLAdresseProposee([{ ...V2, remplace_id: null }], D, { ...V2, remplace_id: null })).toMatch(/à l’adresse du compte qui les envoie\.$/)
    expect(phraseDeLAdresseProposee([V1], D, V1)).toBeNull()
  })

  it('la phrase ne nomme que les types que send-email range à l’adresse du dossier (preparees-66-67-68#1)', () => {
    // La relance de pièces et celle d'une demande répondent toujours à qui les envoie : « les autres e-mails du dossier »
    // mentait pour elles. Les types sont lus dans la source de send-email, jamais recopiés.
    const types = /const TYPES_A_L_ADRESSE_DU_DOSSIER: readonly string\[\] = \[([^\]]*)\]/.exec(SEND_EMAIL)?.[1]
    expect(types).toBeDefined()
    expect(types!.split(',').map(t => t.trim().replace(/"/g, '')).sort()).toEqual(['devis', 'facture', 'relance_facture'])
    for (const versions of [[V1, V2], [{ ...V2, remplace_id: null }]]) {
      const phrase = phraseDeLAdresseProposee(versions, D, versions[versions.length - 1])!
      expect(phrase).toContain('Les factures, les devis et les relances de factures des autres comptes répondent en attendant à ')
      expect(phrase).not.toMatch(/autres e-mails du dossier/)
    }
  })

  it('la confirmation ne promet pas « tous les e-mails du dossier » : les types de send-email, et eux seuls (jour-13#1)', () => {
    const fait = CONFIRMATION_DE_L_ADRESSE.fait
    expect(fait).not.toMatch(/tous les e-mails/)
    expect(fait).toContain('les factures, les devis et les relances de factures du dossier')
    expect(fait).toContain('La relance de pièces et celle d’une demande répondent toujours à qui les envoie')
  })
})

describe('les refus de la confirmation, dits avant le clic', () => {
  it('la courante proposée se confirme ; une remplacée, une sans adresse, une confirmée, une inconnue se refusent', () => {
    expect(refusDeConfirmerLAdresse(D, 'v3', [V1, V2, V3])).toBeNull()
    expect(refusDeConfirmerLAdresse(D, 'v2', [V1, V2, V3])).toEqual({
      cle: 'pas_courante',
      message: `D'autres paramètres de facturation ont été enregistrés entre-temps (le ${jourEtHeureAParis(V3.cree_le)}) : relire avant de confirmer l'adresse de réponse.`,
    })
    expect(refusDeConfirmerLAdresse(D, 'v1', [V1])?.toString()).toBe('[object Object]')
    expect((refusDeConfirmerLAdresse(D, 'v1', [V1]) as { cle: string }).cle).toBe('deja_confirmee')
    expect((refusDeConfirmerLAdresse(D, 'x', [version({ id: 'x' })]) as { cle: string }).cle).toBe('sans_adresse')
    expect((refusDeConfirmerLAdresse(D, 'zz', [V1]) as { cle: string }).cle).toBe('introuvable')
  })

  it('sur une chaîne rompue ou un état non lu : rompue, aucun geste', () => {
    expect(refusDeConfirmerLAdresse(D, 'v3', [V1, V2, { ...V3, remplace_id: 'v1' }])).toBe('rompue')
    expect(refusDeConfirmerLAdresse(D, 'v2', [V1, { ...V2, adresse_de_reponse_etat: undefined }])).toBe('rompue')
  })
})
