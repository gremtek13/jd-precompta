import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { argumentsSql, codesSql, messagesSql } from '../test/raiseSql'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'
import { REFUS_SANS_NOM_DE_CONTACT_EN_BASE, leContactSansSonNom } from './contactSansSonNom'
import {
  MODELE_DU_SIRET_PRIS_SANS_NOM_DE_CONTACT, REFUS_ENREGISTREMENT_CONTACT, REFUS_ENREGISTREMENT_CONTACT_SANS_NOM_DE_CONTACT,
  refusEnregistrementContact, refusEnregistrementContactSelon, refusEnregistrementContactSelonLEtat, type ContactPourSiret,
} from './contacts'
import { refusDesLignes, refusDesLignesSelon, refusImportContacts, refusImportContactsSelon } from './contactsImport'
import { REFUS_DU_DELIEMENT, REFUS_DU_DELIEMENT_SANS_NOM_DE_CONTACT, refusDuDeliement, refusDuDeliementSelon } from './fichesLiees'
import type { IdentiteLue } from './fichesLiees'

// LES REFUS DE LA BASE SANS LE NOM D'UN CONTACT (PATIENTSQL-Q2 (A), la n° 204 `refus_sans_nom_de_contact`, en production depuis le
// 28/12/2026, 342, par l'outil ; rangée dans l'export sous 20261228190834).
// Ce que la base fait, l'essai le joue sur une réplique (supabase/essais/refusSansNomDeContact.sql) ; ici, le texte : chaque corps
// posé est celui de la production à son refus près (le nom remplacé par le code, un commentaire), plus aucun nom n'y est lu dans
// un refus, les empreintes se tiennent entre la migration, son retour et les essais, le retour rend les corps d'hier ; et les
// modules qui redisent ce refus, sous `REFUS_SANS_NOM_DE_CONTACT_EN_BASE`, confrontés mot pour mot à la préparée et à l'essai,
// baissés par les mots d'hier.
const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'refus_sans_nom_de_contact'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261228204100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/refusSansNomDeContact.sql'), 'utf8')
/** Les essais qui jouent ce refus et suivent les mots que la base porte : ils reconnaissent la n° 204 à son nom dans le corps. */
const ESSAIS_QUI_LA_RECONNAISSENT = ['contacts', 'importContacts', 'fichesLieesAuxDossiers']
  .map((n) => ({ nom: n, texte: readFileSync(resolve(RACINE, `supabase/essais/${n}.sql`), 'utf8') }))
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
const md5 = (texte: string) => createHash('md5').update(texte.replace(/\r/g, ''), 'utf8').digest('hex')
/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, jusqu'au délimiteur fermant exclu. */
const prosrc = (definition: string) => {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length)
}
const rangee = migrationRangee(NOM)
/** L'export d'avant elle : en entier tant qu'elle est préparée ; rangée, ce qui la précède. */
const AVANT = fichiersDuSchema().filter((f) => !rangee || f.chemin < LA_MIGRATION[0])

const FONCTIONS = [
  { nom: 'enregistrer_contact', signature: 'uuid, uuid, jsonb', entete: 'p_dossier_id uuid, p_contact_id uuid, p_contact jsonb' },
  { nom: 'delier_fiche_liee', signature: 'uuid, uuid, timestamptz', entete: 'p_dossier_id uuid, p_contact_id uuid, p_modifie_le timestamptz' },
].map((f) => {
  const neuves = definitionsSql(f.nom, [{ chemin: LA_MIGRATION[0], texte: MIGRATION }])
  const rendues = definitionsSql(f.nom, [{ chemin: 'retour', texte: RETOUR }])
  return { ...f, neuves, rendues, hier: prosrc(definitionsSql(f.nom, AVANT).at(-1)!.definition), neuf: prosrc(neuves[0]?.definition ?? '') }
})

/** Le commentaire que la n° 204 pose devant le refus : trois lignes. */
const COMMENTAIRE = /\n *-- Ce refus nomme l'autre contact par son code \(C00001…, posé par la base à sa création, codes_des_clients\), jamais par\n *-- son nom \(refus_sans_nom_de_contact, la préparée n° 204, PATIENTSQL-Q2\) : un refus part aussi au journal de la base, et\n *-- le nom d'un client peut être celui d'une personne\.\n/g
const MOTS_NEUFS = "'Le SIRET « % » est déjà celui du contact % : un établissement ne se range qu''une fois par dossier.'"
const MOTS_D_HIER = "'Le SIRET « % » est déjà celui du contact « % »% : un établissement ne se range qu''une fois par dossier.'"
const VALEUR_NEUVE = "v_autre.code_client || case when v_autre.retire_le is not null then ' (retiré)' else '' end"
const VALEURS_D_HIER = "case when char_length(v_autre.nom) > 80 then left(v_autre.nom, 79) || '…' else v_autre.nom end, "
  + "case when v_autre.retire_le is not null then ' (retiré)' else '' end"
/** Les blancs réduits : un argument sur plusieurs lignes se compare à ceux qu'il remplace. */
const blancs = (sql: string) => sql.replace(/\s+/g, ' ').trim()
/** Un corps de la n° 204 ramené à celui d'hier : le commentaire retiré, les mots et les valeurs d'hier rendus. */
const ramene = (neuf: string) => blancs(neuf.replace(COMMENTAIRE, '\n')).split(MOTS_NEUFS).join(MOTS_D_HIER).split(VALEUR_NEUVE).join(VALEURS_D_HIER)

describe('les refus sans le nom d’un contact, en base (la n° 204, en production depuis le 28/12/2026, 342)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/(preparees/20261228204000|schema/\\d{14})_${NOM}\\.sql$`))
    for (const f of FONCTIONS) {
      expect(f.neuves, f.nom).toHaveLength(1)
      expect(f.rendues, f.nom).toHaveLength(1)
      expect(f.neuves[0].definition, f.nom).toContain(`create or replace function public.${f.nom}(${f.entete})\nreturns public.contacts`)
    }
    expect(existsSync(resolve(RACINE, 'supabase/essais/refusSansNomDeContact.sql'))).toBe(true)
  })

  it('chaque corps est celui de la production à son refus près : le nom remplacé par le code, une seule valeur', () => {
    for (const f of FONCTIONS) {
      expect(f.hier.length, f.nom).toBeGreaterThan(0)
      expect(ramene(f.neuf), f.nom).toBe(blancs(f.hier))
      // Le refus d'hier, une fois, et lui seul nommait un contact ; le neuf ne lit plus le nom de l'autre dans un refus.
      expect(messagesSql(f.hier).filter((m) => m.includes('du contact « % »')), f.nom).toHaveLength(1)
      expect(messagesSql(f.neuf).filter((m) => m.includes('« % »%')), f.nom).toEqual([])
      expect(argumentsSql(f.neuf).flat().filter((a) => /\bnom\b/.test(a)), f.nom).toEqual([])
      expect(argumentsSql(f.hier).flat().filter((a) => /v_autre\.nom/.test(a)), f.nom).toHaveLength(1)
      expect(argumentsSql(f.neuf).flat().filter((a) => a === VALEUR_NEUVE), f.nom).toHaveLength(1)
      // Le commentaire, une fois ; le nom de la migration dans le corps (les essais la reconnaissent ainsi), hier ne le portait pas.
      expect(f.neuf.match(COMMENTAIRE), f.nom).toHaveLength(1)
      expect(f.neuf, f.nom).toContain(NOM)
      expect(f.hier, f.nom).not.toContain(NOM)
      // Les mêmes codes, dans le même ordre, et le même nombre de refus.
      expect(codesSql(f.neuf), f.nom).toEqual(codesSql(f.hier))
      expect(messagesSql(f.neuf).length, f.nom).toBe(messagesSql(f.hier).length)
      expect(f.neuves[0].definition, f.nom).toMatch(/language plpgsql\s+security definer\s+set search_path = public/)
    }
  })

  it('les fonctions que sa garde de tête suppose sont, à l’empreinte de leur corps, celles de l’export d’avant elle', () => {
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    for (const f of FONCTIONS) {
      expect(tete, f.nom).toContain(`('${f.nom}(${f.signature})', '${md5(f.hier)}')`)
      expect(tete, f.nom).toContain(`('${f.nom}(${f.signature})', '${md5(f.neuf)}')`)
    }
    // La colonne que le refus neuf lit, tenue non nulle par la base.
    expect(tete).toContain("a.attname = 'code_client'")
    expect(tete).toContain('a.attnotnull')
  })

  it('l’empreinte de chaque corps posé est celle que ses gardes, son retour et l’essai attendent', () => {
    for (const f of FONCTIONS) {
      const pose = md5(f.neuf)
      expect(sansCommentaires(MIGRATION).split(`'${pose}'`), f.nom).toHaveLength(3)
      expect(sansCommentaires(MIGRATION).split(`'${md5(f.hier)}'`), f.nom).toHaveLength(2)
      expect(sansCommentaires(RETOUR).split(`'${pose}'`), f.nom).toHaveLength(2)
      expect(ESSAI, f.nom).toContain(`${f.nom}:true:search_path=public:${pose}:true:false`)
    }
    for (const e of [{ nom: 'refusSansNomDeContact', texte: ESSAI }, ...ESSAIS_QUI_LA_RECONNAISSENT]) {
      expect(sansCommentaires(e.texte), e.nom).toMatch(new RegExp(`position\\('${NOM}' in `))
    }
  })

  it('le retour rend les deux corps d’hier, sans rien retirer ; les deux passent par l’outil', () => {
    for (const f of FONCTIONS) {
      expect(prosrc(f.rendues[0].definition), f.nom).toBe(f.hier)
      expect(sansCommentaires(RETOUR).split(`'${md5(f.hier)}'`), f.nom).toHaveLength(3)
    }
    for (const texte of [MIGRATION, RETOUR]) {
      expect(sansCommentaires(texte)).not.toMatch(/\bdrop\b|\btruncate\b|\balter\b|\bgrant\b|\brevoke\b|\bpolicy\b|\bdelete\b/i)
      expect(texte).toContain("PAR L'OUTIL")
      expect(texte).not.toContain('À COLLER')
      expect(texte).not.toMatch(/\\u[0-9a-f]{4}/i)
      expect(texte).not.toContain('\r')
    }
  })

  it('l’essai se joue sur une réplique seulement, en une transaction qui s’annule ; sans elle, il attend', () => {
    expect(ESSAI.split('\n\n')[0]).toContain('SUR UNE RÉPLIQUE')
    expect(ESSAI).toContain("raise exception 'ESSAI_HORS_REPLIQUE")
    expect(ESSAI).toMatch(/^begin;$/m)
    expect(ESSAI.trimEnd().endsWith('rollback;')).toBe(true)
    expect(ESSAI).toContain('0. EN ATTENTE de la préparée n° 204')
  })
})

// ── Les modules qui redisent ce refus ─────────────────────────────────────────────────────────────────────────────────

const neufDe = (nom: string) => FONCTIONS.find((f) => f.nom === nom)!.neuf
const hierDe = (nom: string) => FONCTIONS.find((f) => f.nom === nom)!.hier
/** L'écran du déliement écrit l'apostrophe typographique ; la base, la droite. */
const droites = (texte: string) => texte.replace(/’/g, "'")

describe('les modules redisent le refus de la n° 204, à sa place, sous ses mots et son code', () => {
  it('l’enregistrement (contacts.ts) : la liste neuve est celle d’hier, le SIRET déjà rangé seul récrit', () => {
    expect(REFUS_ENREGISTREMENT_CONTACT_SANS_NOM_DE_CONTACT.map((r) => [r.cle, r.rang, r.code]))
      .toEqual(REFUS_ENREGISTREMENT_CONTACT.map((r) => [r.cle, r.rang, r.code]))
    const changes = REFUS_ENREGISTREMENT_CONTACT_SANS_NOM_DE_CONTACT.filter((r, i) => r.modele !== REFUS_ENREGISTREMENT_CONTACT[i].modele)
    expect(changes.map((r) => [r.cle, r.modele])).toEqual([['siret_pris', MODELE_DU_SIRET_PRIS_SANS_NOM_DE_CONTACT]])
    // Chaque modèle neuf est un refus du corps neuf ; chaque modèle d'hier, un refus du corps d'hier.
    for (const r of REFUS_ENREGISTREMENT_CONTACT_SANS_NOM_DE_CONTACT) expect(messagesSql(neufDe('enregistrer_contact')), r.cle).toContain(r.modele)
    for (const r of REFUS_ENREGISTREMENT_CONTACT) expect(messagesSql(hierDe('enregistrer_contact')), r.cle).toContain(r.modele)
    expect(messagesSql(neufDe('enregistrer_contact'))).not.toContain(REFUS_ENREGISTREMENT_CONTACT.find((r) => r.cle === 'siret_pris')!.modele)
    expect(refusEnregistrementContactSelonLEtat(false)).toBe(REFUS_ENREGISTREMENT_CONTACT)
    expect(refusEnregistrementContactSelonLEtat(true)).toBe(REFUS_ENREGISTREMENT_CONTACT_SANS_NOM_DE_CONTACT)
  })

  it('le déliement (fichesLiees.ts) : les refus de la fonction, dans son ordre, le SIRET déjà rangé seul récrit', () => {
    const changes = REFUS_DU_DELIEMENT_SANS_NOM_DE_CONTACT.filter((r, i) => r.modele !== REFUS_DU_DELIEMENT[i].modele)
    expect(changes.map((r) => r.cle)).toEqual(['siret'])
    expect(messagesSql(neufDe('delier_fiche_liee'))).toEqual(REFUS_DU_DELIEMENT_SANS_NOM_DE_CONTACT.map((r) => droites(r.modele)))
    expect(codesSql(neufDe('delier_fiche_liee'))).toEqual(REFUS_DU_DELIEMENT_SANS_NOM_DE_CONTACT.map((r) => r.code))
    expect(messagesSql(hierDe('delier_fiche_liee'))).toEqual(REFUS_DU_DELIEMENT.map((r) => droites(r.modele)))
    expect(REFUS_DU_DELIEMENT_SANS_NOM_DE_CONTACT.map((r) => r.cle)).toEqual(REFUS_DU_DELIEMENT.map((r) => r.cle))
  })
})

// ── L'essai, refus par refus : ce que le module dit, l'essai l'attend en toutes lettres ────────────────────────────────

const D = '20400000-0000-4000-8000-0000000000d1'
const contact = (c: Partial<ContactPourSiret> & Pick<ContactPourSiret, 'id' | 'code_client'>): ContactPourSiret => ({
  dossier_id: D, siret: null, nom: 'ESSAI 204 JETON204', retire_le: null, ...c,
})
const CA = contact({ id: 'ca', code_client: 'C00001', nom: 'ESSAI 204 JETON204 DUPONT Jean', siret: '12345678200010' })
const CB = contact({ id: 'cb', code_client: 'C00002', nom: 'ESSAI 204 JETON204 MARTIN Paule', siret: '10000020700017', retire_le: '2026-12-28T08:00:00Z' })
const CC = contact({ id: 'cc', code_client: 'C00003', nom: 'ESSAI 204 JETON204 SANS SIRET' })
const DANS_D = [CA, CB, CC]
const saisie = (siren: string, siret: string, nom = 'Essai deux cent quatre') => ({ nom, type_client: 'assujetti', adresse: 'Adresse fictive', siren, siret })
const enregistrer = (cible: Parameters<typeof refusEnregistrementContactSelon>[2], s: unknown, contacts: readonly ContactPourSiret[], sans: boolean) =>
  refusEnregistrementContactSelon(D, null, cible, s, contacts, sans)?.message ?? null
const IMPORT_B4 = [{ nom: 'Essai import un', type_client: 'etranger', adresse: 'Adresse fictive' }, saisie('123456782', '12345678200010', 'Essai import deux')]
const IMPORT_B5 = [saisie('987654324', '98765432400027', 'ESSAI 204 JETON204 ÉTABLISSEMENT'),
  { nom: 'Essai import deux', type_client: 'etranger', adresse: 'Adresse fictive' }, saisie('987654324', '98765432400027', 'Essai import trois')]
const LONG = contact({ id: 'long', code_client: 'C00004', nom: `ESSAI 204 JETON204 ${'é'.repeat(100)}`, siret: '44306184100013' })
const IDENTITE_DE_C4: IdentiteLue = {
  contact_id: 'f4', dossier_client_id: '20400000-0000-4000-8000-0000000000d3', dossier_present: true, tiers_nom: 'ESSAI 204 JETON204 CLIENT SAS',
  tiers_adresse: 'ESSAI 204 RUE DU CLIENT', tiers_siret: '73282932000017', tiers_siren: '732829320', type_client: 'assujetti',
}
const F4 = { id: 'f4', dossier_client_id: '20400000-0000-4000-8000-0000000000d3', retire_le: null, adresse_electronique: null }
const H = { id: 'h', nom: 'ESSAI 204 JETON204 À LA MAIN', siret: '73282932000017', retire_le: null as string | null, code_client: 'C00002' }
const delier = (h: typeof H, sans: boolean) => {
  const m = refusDuDeliementSelon({ fiche: F4, identite: IDENTITE_DE_C4, contacts: [{ ...F4, nom: null, siret: null, code_client: 'C00001' }, h] }, sans)
  return m === null ? null : droites(m)
}

const CAS: { essai: string; module: (sans: boolean) => string | null }[] = [
  { essai: 'RC-B1', module: (s) => enregistrer({ nouveau: true }, saisie('123456782', '12345678200010'), DANS_D, s) },
  { essai: 'RC-B2', module: (s) => enregistrer({ nouveau: true }, saisie('100000207', '10000020700017'), DANS_D, s) },
  { essai: 'RC-B3', module: (s) => enregistrer({ nouveau: false, contact: { id: 'cc', dossier_id: D, retire_le: null, efface_le: null } },
    saisie('123456782', '12345678200010', 'ESSAI 204 JETON204 SANS SIRET'), DANS_D, s) },
  { essai: 'RC-B4', module: (s) => refusImportContactsSelon(D, null, IMPORT_B4, DANS_D, s)?.message ?? null },
  { essai: 'RC-B5', module: (s) => refusImportContactsSelon(D, null, IMPORT_B5, DANS_D, s)?.message ?? null },
  { essai: 'RC-B6', module: (s) => enregistrer({ nouveau: true }, saisie('443061841', '44306184100013'), [...DANS_D, LONG], s) },
  { essai: 'RC-C1', module: (s) => delier(H, s) },
  { essai: 'RC-C2', module: (s) => delier({ ...H, retire_le: '2026-12-28T09:00:00Z' }, s) },
]
/** Ce que l'essai attend, en toutes lettres : `'23505 <message>'`, l'apostrophe doublée de SQL. */
const attendu = (message: string) => `'23505 ${message.replace(/'/g, "''")}'`

describe('chaque refus que l’essai provoque, le module le dit à l’octet (le drapeau levé), et sans le nom', () => {
  it('levé : les mots que l’essai attend de la base, en toutes lettres', () => {
    for (const c of CAS) {
      const message = c.module(true)
      expect(message, c.essai).not.toBeNull()
      if (message === null) continue
      const ligne = ESSAI.split('\n').findIndex((l) => l.includes(`'${c.essai}. `))
      expect(ligne, c.essai).toBeGreaterThan(0)
      expect(ESSAI.split('\n').slice(ligne, ligne + 3).join('\n'), c.essai).toContain(attendu(message))
      expect(message, c.essai).not.toMatch(/JETON204|DUPONT|MARTIN|À LA MAIN|…|« C\d/)
    }
  })

  it('baissé : les mots d’hier, le nom entre guillemets', () => {
    for (const c of CAS) {
      // L'import de RC-B4 heurte CA ; ses deux lignes d'essai ne portent pas le jeton, CA si.
      expect(c.module(false), c.essai).toMatch(/du contact « ESSAI 204 JETON204 /)
    }
    // Le nom long, coupé à quatre-vingts caractères comme hier (RC-B6).
    expect(CAS.find((c) => c.essai === 'RC-B6')!.module(false)).toContain(`« ESSAI 204 JETON204 ${'é'.repeat(60)}…`)
  })

  it('l’import nomme le contact d’une ligne précédente par le code qu’elle reçoit, comme la base (RC-B5)', () => {
    // Le dernier code posé du dossier est C00003 : la ligne 1 reçoit C00004, la 2 C00005 ; la 3 heurte la 1.
    const sans = refusDesLignesSelon(D, null, IMPORT_B5, DANS_D, true)
    expect(sans.map((r) => r?.message ?? null)).toEqual([null, null,
      "Ligne 3 : Le SIRET « 98765432400027 » est déjà celui du contact C00004 : un établissement ne se range qu'une fois par dossier."])
    expect(refusDesLignesSelon(D, null, IMPORT_B5, DANS_D, false)[2]?.message)
      .toBe("Ligne 3 : Le SIRET « 98765432400027 » est déjà celui du contact « ESSAI 204 JETON204 ÉTABLISSEMENT » : un établissement ne se range qu'une fois par dossier.")
    // Une ligne refusée de l'aperçu ne prend aucun code : ôtée, la suivante reçoit celui qu'elle aurait eu.
    const avecUnRefus = [{ nom: '', type_client: 'etranger', adresse: 'Adresse fictive' }, ...IMPORT_B5]
    expect(refusDesLignesSelon(D, null, avecUnRefus, DANS_D, true)[3]?.message)
      .toBe("Ligne 4 : Le SIRET « 98765432400027 » est déjà celui du contact C00004 : un établissement ne se range qu'une fois par dossier.")
    // Un dossier dont un code a été sauté (un contact effacé garde le sien) : le suivant du plus haut.
    expect(refusImportContactsSelon(D, null, IMPORT_B5, [...DANS_D, contact({ id: 'z', code_client: 'C00009' })], true)?.message)
      .toBe("Ligne 3 : Le SIRET « 98765432400027 » est déjà celui du contact C00010 : un établissement ne se range qu'une fois par dossier.")
    // Le même jugement sous l'état neuf, la ligne 1 devenue la ligne vue : son code est celui que la base lui poserait.
    const vue = contact({ id: 'ligne 1 de l’import', code_client: 'C00004', nom: 'ESSAI 204 JETON204 ÉTABLISSEMENT', siret: '98765432400027' })
    expect(enregistrer({ nouveau: true }, IMPORT_B5[2], [...DANS_D, vue], true))
      .toBe("Le SIRET « 98765432400027 » est déjà celui du contact C00004 : un établissement ne se range qu'une fois par dossier.")
    expect(ESSAI).toContain(attendu("Ligne 3 : Le SIRET « 98765432400027 » est déjà celui du contact C00004 : un établissement ne se range qu'une fois par dossier."))
    expect(ESSAI).toContain(attendu("Ligne 2 : Le SIRET « 12345678200010 » est déjà celui du contact C00001 : un établissement ne se range qu'une fois par dossier."))
  })
})

describe('le contact nommé comme la base le nomme (leContactSansSonNom)', () => {
  it('son code ; un code absent ou d’une autre forme ne s’invente pas', () => {
    expect(leContactSansSonNom({ code_client: 'C00003' })).toBe('C00003')
    expect(leContactSansSonNom({ code_client: 'C99999' })).toBe('C99999')
    expect(leContactSansSonNom({})).toBe('(code non lu)')
    expect(leContactSansSonNom({ code_client: null })).toBe('(code non lu)')
    expect(leContactSansSonNom({ code_client: 'C0003' })).toBe('(code non lu)')
    expect(leContactSansSonNom({ code_client: 'Dupont' })).toBe('(code non lu)')
  })
})

describe('le drapeau REFUS_SANS_NOM_DE_CONTACT_EN_BASE', () => {
  it('suit l’export : levé le jour où la préparée y entre', () => {
    expect(REFUS_SANS_NOM_DE_CONTACT_EN_BASE).toBe(migrationRangee(NOM))
  })

  it('le chemin par défaut des deux jugements est celui du drapeau', () => {
    const s = saisie('123456782', '12345678200010')
    expect(refusEnregistrementContact(D, null, { nouveau: true }, s, DANS_D))
      .toEqual(refusEnregistrementContactSelon(D, null, { nouveau: true }, s, DANS_D, REFUS_SANS_NOM_DE_CONTACT_EN_BASE))
    const e = { fiche: F4, identite: IDENTITE_DE_C4, contacts: [H] }
    expect(refusDuDeliement(e)).toBe(refusDuDeliementSelon(e, REFUS_SANS_NOM_DE_CONTACT_EN_BASE))
    expect(refusImportContacts(D, null, IMPORT_B5, DANS_D)).toEqual(refusImportContactsSelon(D, null, IMPORT_B5, DANS_D, REFUS_SANS_NOM_DE_CONTACT_EN_BASE))
    expect(refusDesLignes(D, null, IMPORT_B5, DANS_D)).toEqual(refusDesLignesSelon(D, null, IMPORT_B5, DANS_D, REFUS_SANS_NOM_DE_CONTACT_EN_BASE))
  })
})
