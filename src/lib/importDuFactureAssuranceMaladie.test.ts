import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { BordereauLu } from './bordereauDeTeletransmission'
import { motsDuCabinet } from './espaceVentes'
import { factureDesBordereaux } from './factureAssuranceMaladie'
import {
  corpsDeLImportDuFacture,
  FACTURES_ASSURANCE_MALADIE_EN_BASE,
  FACTURES_ASSURANCE_MALADIE_PREVUES,
  MESSAGE_DE_L_IMPORT_APRES_LA_PURGE_EN_BASE,
  REFUS_DE_LA_FONCTION_DU_FACTURE,
  REFUS_DE_L_IMPORT_DU_FACTURE,
  refusDeLImportDuFacture,
  refusDuLotDejaImporte,
  refusDuLotDUnImportSansRegistre,
  type ImportDuFactureAEnvoyer,
} from './importDuFactureAssuranceMaladie'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { definitionsSql, derniereDefinitionSql } from '../test/schema'

// L'IMPORT DU FACTURÉ À L'ASSURANCE MALADIE (conception 59, BOR3) : les refus de la base, confrontés au texte de la migration
// préparée et redits sous ses mots ; un relevé de la base rejugé à l'identique ; le corps de l'appel, tiré de BOR2, que la
// base accepte. L'essai de la base : supabase/essais/facturesAssuranceMaladie.sql, sur une réplique. Des numéros de lot faits
// de 9, des caisses « VILLE FICTIVE », des montants inventés.

const MIGRATION = 'supabase/schema/20261120110200_factures_assurance_maladie.sql'
const RETOUR = 'supabase/preparees/retour/20261119140100_retour_factures_assurance_maladie.sql'
const ESSAIS = ['supabase/essais/facturesAssuranceMaladie.sql', 'supabase/essais/facturesAssuranceMaladieSuppression.sql']
const texteDeLaMigration = readFileSync(resolve(process.cwd(), MIGRATION), 'utf8')
const JOUR = '2026-11-19'

const bon = (): ImportDuFactureAEnvoyer => ({
  version: 1,
  lots: [
    { numero: 900101, cree_le: '2026-11-14', caisse: 691, nombre_de_factures: 3 },
    { numero: 900102, cree_le: '2026-11-14', caisse: 691, nombre_de_factures: 2 },
    { numero: 900103, cree_le: '2026-11-15', caisse: 692, nombre_de_factures: 4 },
  ],
  agregats: [
    { date_creation_lot: '2026-11-14', part: 'obligatoire', regime: 1, caisse: 691, organisme_complementaire: null, montant_centimes: 12000, nombre_de_lots: 2, nombre_de_factures: 5 },
    { date_creation_lot: '2026-11-14', part: 'complementaire', regime: null, caisse: null, organisme_complementaire: null, montant_centimes: 3000, nombre_de_lots: 2, nombre_de_factures: 5 },
    { date_creation_lot: '2026-11-15', part: 'obligatoire', regime: 1, caisse: 692, organisme_complementaire: null, montant_centimes: 8000, nombre_de_lots: 1, nombre_de_factures: 4 },
  ],
})
const avec = (chemin: (string | number)[], valeur: unknown): unknown => {
  const copie = JSON.parse(JSON.stringify(bon())) as Record<string, unknown>
  let o: Record<string, unknown> = copie
  for (const c of chemin.slice(0, -1)) o = o[c] as Record<string, unknown>
  o[chemin[chemin.length - 1]] = valeur
  return copie
}

describe('le drapeau et les fichiers de la migration', () => {
  it('la base levée, l’écran (BOR4) ouvert depuis le 20/11/2026 ; la migration dans l’export (en production depuis le 20/11/2026), son retour et ses essais à côté', () => {
    expect(FACTURES_ASSURANCE_MALADIE_EN_BASE).toBe(true)
    expect(FACTURES_ASSURANCE_MALADIE_PREVUES).toBe(true)
    for (const f of [MIGRATION, RETOUR, ...ESSAIS]) expect(existsSync(resolve(process.cwd(), f))).toBe(true)
    expect(existsSync(resolve(process.cwd(), 'supabase/preparees/20261119140000_factures_assurance_maladie.sql'))).toBe(false)
  })
})

describe('les mots de la base, au caractère près', () => {
  const sql = (s: string) => s.replace(/''/g, '\'')
  it('les huit constantes du refus sont celles de `refus_de_l_import_des_factures_assurance_maladie`, dans son ordre', () => {
    const constantes = [...texteDeLaMigration.matchAll(/c_(\w+) constant text := '((?:[^']|'')*)';/g)].map((m) => [m[1], sql(m[2])])
    const R = REFUS_DE_L_IMPORT_DU_FACTURE
    expect(constantes).toEqual([
      ['forme', R.forme], ['nombre', R.nombre], ['lot', R.lot], ['a_venir', R.aVenir], ['doublon_lot', R.doublonLot],
      ['total', R.total], ['doublon_total', R.doublonTotal], ['coherence', R.coherence],
    ])
  })

  it('les refus de la fonction d’import : l’accès, un lot déjà importé, un import restauré (BOR3), sous leurs jours', () => {
    expect(texteDeLaMigration).toContain(`'${REFUS_DE_LA_FONCTION_DU_FACTURE.acces}'`)
    expect(refusDuLotDejaImporte(2, '2026-11-19')).toBe('Le bordereau 2 de l\'envoi a déjà été importé le 19/11/2026 : un lot ne s\'importe pas deux fois.')
    expect(texteDeLaMigration).toContain('\'Le bordereau % de l\'\'envoi a déjà été importé le % : un lot ne s\'\'importe pas deux fois.\'')
    expect(refusDuLotDUnImportSansRegistre('2026-11-14', false)).toBe('Un import restauré, dont la sauvegarde ne porte pas le registre des lots, couvre le 14/11/2026 : le retirer d\'abord, puis réimporter ses bordereaux.')
    expect(texteDeLaMigration).toContain('\'Un import restauré, dont la sauvegarde ne porte pas le registre des lots, couvre le % : le retirer d\'\'abord, puis réimporter ses bordereaux.\'')
  })

  it('l’empreinte de la base : le HMAC-SHA-256 de « lot:numéro:date:caisse » sous la clé du dossier, deux fois écrit à l’identique', () => {
    const formule = "extensions.hmac(convert_to('lot:' || ((x ->> 'numero')::numeric)::bigint::text || ':'"
    expect(texteDeLaMigration).toContain(formule)
    expect(texteDeLaMigration).toContain("extensions.hmac(convert_to('lot:' || ((x.lot ->> 'numero')::numeric)::bigint::text || ':'")
    expect(texteDeLaMigration.match(/v_cle, 'sha256'\)/g)).toHaveLength(2)
  })
})

describe('refusDeLImportDuFacture redit la forme que la base exige, dans son ordre (les étapes 33 à 56 de l’essai)', () => {
  const R = REFUS_DE_L_IMPORT_DU_FACTURE
  it.each([
    ['bien formé', bon(), null],
    ['la version 2', avec(['version'], 2), R.forme],
    ['une clé de plus, un texte libre', { ...bon(), note: 'texte libre' }, R.forme],
    ['sans totaux', (() => { const c = bon() as Partial<ImportDuFactureAEnvoyer>; delete c.agregats; return c })(), R.forme],
    ['aucun lot', avec(['lots'], []), R.nombre],
    ['aucun total : les lots seuls', avec(['agregats'], []), null],
    ['un lot qui porte un nom', avec(['lots', 0, 'nom'], 'DUPONT-ESSAI'), R.lot],
    ['un numéro de lot écrit en texte', avec(['lots', 0, 'numero'], '900101'), R.lot],
    ['un numéro de lot de dix chiffres', avec(['lots', 0, 'numero'], 1_000_000_000), R.lot],
    ['un numéro de lot nul', avec(['lots', 0, 'numero'], 0), R.lot],
    ['une date de création qui n’existe pas', avec(['lots', 0, 'cree_le'], '2026-02-30'), R.lot],
    ['une date d’avant 1990', avec(['lots', 0, 'cree_le'], '1989-12-31'), R.lot],
    ['un lot créé demain', avec(['lots', 0, 'cree_le'], '2026-11-20'), R.aVenir],
    ['une caisse de quatre chiffres', avec(['lots', 0, 'caisse'], 1000), R.lot],
    ['un lot sans facture', avec(['lots', 0, 'nombre_de_factures'], 0), R.lot],
    ['un lot de plus de 10 000 factures', avec(['lots', 0, 'nombre_de_factures'], 10_001), R.lot],
    ['deux lots de même empreinte', avec(['lots', 1, 'numero'], 900101), R.doublonLot],
    ['deux lots de même numéro et de même date, de deux caisses : deux lots (la caisse est de l’empreinte)', {
      version: 1, agregats: [], lots: [{ numero: 900201, cree_le: '2026-11-18', caisse: 691, nombre_de_factures: 1 },
        { numero: 900201, cree_le: '2026-11-18', caisse: 692, nombre_de_factures: 1 }],
    }, null],
    ['le même lot écrit 7 puis 7.0 : un doublon', {
      version: 1, agregats: [], lots: [{ numero: 7, cree_le: '2026-11-18', caisse: 691, nombre_de_factures: 1 },
        { numero: 7.0, cree_le: '2026-11-18', caisse: 691.0, nombre_de_factures: 1 }],
    }, R.doublonLot],
    ['un total dont la part est hors de la liste', avec(['agregats', 0, 'part'], 'forfait'), R.total],
    ['une part obligatoire sans son régime', avec(['agregats', 0, 'regime'], null), R.total],
    // Filet du 01/01/2027 (filet-facture-am#1) : les bornes du régime que la base admet, 0 à 99 (le SLM au régime 99).
    ['une part obligatoire au régime 99, la borne haute de la base', avec(['agregats', 0, 'regime'], 99), null],
    ['une part obligatoire au régime 0, la borne basse de la base', avec(['agregats', 0, 'regime'], 0), null],
    ['une part obligatoire au régime 100', avec(['agregats', 0, 'regime'], 100), R.total],
    ['une part obligatoire au régime -1', avec(['agregats', 0, 'regime'], -1), R.total],
    ['une part obligatoire sous un organisme complémentaire', avec(['agregats', 0, 'organisme_complementaire'], 12345678), R.total],
    ['une part complémentaire sous une caisse', avec(['agregats', 1, 'caisse'], 691), R.total],
    ['une part complémentaire sous son organisme', avec(['agregats', 1, 'organisme_complementaire'], 9_999_999_999), null],
    ['un organisme complémentaire de onze chiffres', avec(['agregats', 1, 'organisme_complementaire'], 10_000_000_000), R.total],
    ['un organisme complémentaire écrit en texte', avec(['agregats', 1, 'organisme_complementaire'], 'MUTUELLE ESSAI'), R.total],
    ['une fraction de centime', avec(['agregats', 0, 'montant_centimes'], 12000.5), R.total],
    ['un total négatif (un lot d’avoirs)', avec(['agregats', 2, 'montant_centimes'], -8000), null],
    ['moins de factures que de lots', avec(['agregats', 0, 'nombre_de_factures'], 1), R.total],
    ['deux totaux de même clé', avec(['agregats', 2], bon().agregats[0]), R.doublonTotal],
    ['un total à une date qu’aucun lot ne porte', avec(['agregats', 2, 'date_creation_lot'], '2026-11-16'), R.coherence],
    ['une part obligatoire sous une caisse qu’aucun lot du jour ne porte', avec(['agregats', 2, 'caisse'], 693), R.coherence],
    ['un total qui compte plus de lots que le jour n’en porte', (() => {
      const c = bon(); c.agregats[1] = { ...c.agregats[1], nombre_de_lots: 3, nombre_de_factures: 5 }; return c
    })(), R.coherence],
    ['un total qui compte plus de factures que ses lots', avec(['agregats', 2, 'nombre_de_factures'], 5), R.coherence],
  ])('%s', (_, imp, attendu) => {
    expect(refusDeLImportDuFacture(imp, JOUR)).toBe(attendu)
  })

  it('l’ordre de la base : un lot fautif décide avant un total fautif ; la forme d’un lot avant sa date', () => {
    const deux = avec(['lots', 0, 'cree_le'], '2026-11-20') as ImportDuFactureAEnvoyer
    deux.agregats[0] = { ...deux.agregats[0], part: 'autre' as never }
    expect(refusDeLImportDuFacture(deux, JOUR)).toBe(REFUS_DE_L_IMPORT_DU_FACTURE.aVenir)
    const forme = avec(['lots', 1, 'caisse'], 1000) as ImportDuFactureAEnvoyer
    forme.lots[0] = { ...forme.lots[0], cree_le: '2026-12-01' }
    expect(refusDeLImportDuFacture(forme, JOUR)).toBe(REFUS_DE_L_IMPORT_DU_FACTURE.aVenir)
    expect(refusDeLImportDuFacture(bon(), '2026-02-30')).toBe(REFUS_DE_L_IMPORT_DU_FACTURE.aVenir)
  })
})

describe('refusDeLImportDuFacture rejuge le relevé de la base : deux cent quarante et un imports tirés d’une graine fixe', () => {
  // Chaque cas a été jugé par `refus_de_l_import_des_factures_assurance_maladie` sur une réplique portée à la migration
  // (19/11/2026) ; le module doit rendre le même refus, au caractère près, ou nul avec elle.
  const releve = JSON.parse(readFileSync(resolve(process.cwd(), 'src/lib/importDuFactureAssuranceMaladie.releve.json'), 'utf8')) as
    { jour: string; cas: { import: unknown; refus: string | null }[] }
  it('chaque refus de la base est celui du module, et chaque issue du refus y paraît', () => {
    expect(releve.cas.length).toBeGreaterThanOrEqual(240)
    const ecarts = releve.cas.filter((c) => refusDeLImportDuFacture(c.import, releve.jour) !== c.refus)
    expect(ecarts).toEqual([])
    const issues = new Set(releve.cas.map((c) => c.refus))
    for (const mots of [...Object.values(REFUS_DE_L_IMPORT_DU_FACTURE), null]) expect(issues).toContain(mots)
  })
})

describe('le corps de l’appel, tiré de BOR2 : la base l’accepte, et il ne se compose qu’à l’appel', () => {
  const bordereau = (o: { lot: number; creeLe: string; code: string; libelle: string; factures: number; caisse: number; mutuelle: number }): BordereauLu => ({
    lot: o.lot, creeLe: o.creeLe, securise: false, organisme: { code: o.code, libelle: o.libelle }, nombreDeFactures: o.factures,
    totaux: { totalCentimes: o.caisse + o.mutuelle, caisseCentimes: o.caisse, mutuelleCentimes: o.mutuelle, assureCentimes: 0 },
  })

  it('cent envois tirés : chaque corps est bien formé pour la base, ses lots et ses totaux ceux de BOR2', () => {
    const t = tirage(20261119)
    const libelles = ['CPAM - VILLE FICTIVE', 'MSA - BOURG FICTIF']
    let prets = 0
    for (let essai = 0; essai < 100; essai++) {
      const n = 1 + entierTire(t, 6)
      const bs: BordereauLu[] = []
      for (let i = 0; i < n; i++) {
        const lot = 900_000_000 + entierTire(t, 99_999_999)
        if (bs.some((b) => b.lot === lot)) continue
        bs.push(bordereau({
          lot, creeLe: `2026-${String(1 + entierTire(t, 10)).padStart(2, '0')}-${String(1 + entierTire(t, 28)).padStart(2, '0')}`,
          code: String(entierTire(t, 4)).padStart(3, '0'), libelle: libelles[entierTire(t, libelles.length)],
          factures: 1 + entierTire(t, 40), caisse: entierTire(t, 500_000) - (entierTire(t, 10) === 0 ? 250_000 : 0),
          mutuelle: entierTire(t, 3) === 0 ? 0 : entierTire(t, 200_000),
        }))
      }
      const r = factureDesBordereaux(bs, { aujourdHui: JOUR, regimesChoisis: [] })
      if (r.etat !== 'pret') continue
      prets++
      const corps = corpsDeLImportDuFacture(r)
      expect(refusDeLImportDuFacture(JSON.parse(JSON.stringify(corps)), JOUR)).toBeNull()
      expect(corps.lots.map((l) => l.numero)).toEqual(bs.map((b) => b.lot))
      expect(corps.agregats.every((a) => a.organisme_complementaire === null)).toBe(true)
      expect(corps.agregats.filter((a) => a.part === 'complementaire').every((a) => a.regime === null && a.caisse === null)).toBe(true)
      const somme = (part: string) => corps.agregats.filter((a) => a.part === part).reduce((s, a) => s + a.montant_centimes, 0)
      expect(somme('obligatoire')).toBe(r.resume.obligatoireCentimes)
      expect(somme('complementaire')).toBe(r.resume.complementaireCentimes)
      // Ce que l'écran montre avant le clic (le résultat de BOR2) ne porte aucun numéro de lot ; le corps, qui part à l'appel, si.
      for (const b of bs) expect(JSON.stringify(r)).not.toContain(String(b.lot))
    }
    expect(prets).toBeGreaterThan(60)
  })

  it('ses clés, et aucune autre : trois pour l’import, quatre par lot, huit par total', () => {
    const r = factureDesBordereaux([bordereau({ lot: 999999001, creeLe: '2026-10-05', code: '691', libelle: 'CPAM - VILLE FICTIVE', factures: 3, caisse: 4500, mutuelle: 1200 })],
      { aujourdHui: JOUR, regimesChoisis: [] })
    if (r.etat !== 'pret') throw new Error(r.etat)
    const corps = corpsDeLImportDuFacture(r)
    expect(Object.keys(corps).sort()).toEqual(['agregats', 'lots', 'version'])
    expect(corps.lots).toEqual([{ numero: 999999001, cree_le: '2026-10-05', caisse: 691, nombre_de_factures: 3 }])
    expect(corps.agregats).toEqual([
      { date_creation_lot: '2026-10-05', part: 'obligatoire', regime: 1, caisse: 691, organisme_complementaire: null, montant_centimes: 4500, nombre_de_lots: 1, nombre_de_factures: 3 },
      { date_creation_lot: '2026-10-05', part: 'complementaire', regime: null, caisse: null, organisme_complementaire: null, montant_centimes: 1200, nombre_de_lots: 1, nombre_de_factures: 3 },
    ])
  })
})

// LE REFUS D'UN LOT SOUS UN IMPORT SANS REGISTRE, DIT JUSTE APRÈS LA PURGE DES EMPREINTES (RGPD5Q1-Q1 (A), 29/11/2026) : la
// migration `message_de_l_import_apres_la_purge` (en production depuis le 30/11/2026, 272) remplace, dans la fonction d'import de BOR3, le seul texte de ce refus — qui ne
// parlait que d'un import restauré et proposait de le retirer puis de réimporter ses bordereaux, faux après la purge de
// minimisation (RGPD5-Q1 (A)). Le drapeau dit si elle est dans l'export ; le module redit les mots du corps en base, l'un ou
// l'autre ; les deux essais les attendent selon le corps en base.
const md5 = (texte: string) => createHash('md5').update(texte, 'utf8').digest('hex')
/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, les retours chariot écartés. */
function corpsDe(definition: string): string {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length).replace(/\r\n/g, '\n')
}
function leFichier(motif: RegExp, dossiers: readonly string[]): string {
  const trouves = dossiers.flatMap((d) => {
    const chemin = resolve(process.cwd(), d)
    return existsSync(chemin) ? readdirSync(chemin).filter((n) => motif.test(n)).map((n) => resolve(chemin, n)) : []
  })
  expect(trouves, String(motif)).toHaveLength(1)
  return readFileSync(trouves[0], 'utf8')
}
const MIGRATION_DU_MESSAGE = leFichier(/^\d{14}_message_de_l_import_apres_la_purge\.sql$/, ['supabase/preparees', 'supabase/schema'])
const RETOUR_DU_MESSAGE = leFichier(/^\d{14}_retour_message_de_l_import_apres_la_purge\.sql$/, ['supabase/preparees/retour'])
const ESSAI_DU_FACTURE = readFileSync(resolve(process.cwd(), ESSAIS[0]), 'utf8')
const ESSAI_DES_PURGES = readFileSync(resolve(process.cwd(), 'supabase/essais/purgesDeMinimisationSuppression.sql'), 'utf8')
/** Le corps de BOR3, en production depuis le 20/11/2026 ; celui que la préparée pose. */
const CORPS_DE_BOR3 = '7a4d62773ec7914e7cc9259b3de82db2'
const CORPS_DU_MESSAGE = '32882a0c7e7b34a069720f807e57de3d'
/** Les mots du module en littéral SQL, tel que le corps les écrit : le jour rendu à `%`, les apostrophes doublées. */
const enLitteral = (mots: string, jour: string) => `'${mots.replace(jour, '%').replace(/'/g, '\'\'')}'`

describe('le refus d’un lot sous un import sans registre, dit juste après la purge des empreintes (RGPD5Q1-Q1 (A))', () => {
  const avant = definitionsSql('importer_factures_assurance_maladie', [{ chemin: 'bor3', texte: texteDeLaMigration }])
  const apres = definitionsSql('importer_factures_assurance_maladie', [{ chemin: 'message', texte: MIGRATION_DU_MESSAGE }])
  const ancien = enLitteral(refusDuLotDUnImportSansRegistre('2026-11-14', false), '14/11/2026')
  const neuf = enLitteral(refusDuLotDUnImportSansRegistre('2026-11-14', true), '14/11/2026')

  it('le drapeau suit l’export ; le corps posé est celui de BOR3, ce seul message changé, en-tête de la fonction compris', () => {
    const exportee = readdirSync(resolve(process.cwd(), 'supabase/schema')).some((n) => /^\d{14}_message_de_l_import_apres_la_purge\.sql$/.test(n))
    expect(MESSAGE_DE_L_IMPORT_APRES_LA_PURGE_EN_BASE).toBe(exportee)
    expect(md5(corpsDe(derniereDefinitionSql('importer_factures_assurance_maladie'))))
      .toBe(MESSAGE_DE_L_IMPORT_APRES_LA_PURGE_EN_BASE ? CORPS_DU_MESSAGE : CORPS_DE_BOR3)
    expect(avant).toHaveLength(1)
    expect(apres).toHaveLength(1)
    expect(md5(corpsDe(avant[0].definition))).toBe(CORPS_DE_BOR3)
    expect(md5(corpsDe(apres[0].definition))).toBe(CORPS_DU_MESSAGE)
    // Le message neuf, une fois ; rendu à l'ancien, la définition est celle de BOR3 à l'octet près (sécurité, chemin, résultat).
    expect(corpsDe(apres[0].definition).split(neuf)).toHaveLength(2)
    expect(corpsDe(apres[0].definition).replace(neuf, ancien)).toBe(corpsDe(avant[0].definition))
    expect(apres[0].definition.replace(neuf, ancien)).toBe(avant[0].definition.replace('create function', 'create or replace function'))
  })

  it('la garde de tête part du corps de BOR3 et refuse une seconde application ; celle de fin relit le corps posé ; le retour rend BOR3 et son commentaire', () => {
    const garde = /do \$garde\$([\s\S]*?)\$garde\$/.exec(MIGRATION_DU_MESSAGE)![1]
    expect(garde).toContain(`is distinct from '${CORPS_DE_BOR3}'`)
    expect(garde).toContain(`= '${CORPS_DU_MESSAGE}' then`)
    expect(/do \$fin\$([\s\S]*?)\$fin\$/.exec(MIGRATION_DU_MESSAGE)![1]).toContain(`is distinct from '${CORPS_DU_MESSAGE}'`)
    const rendu = definitionsSql('importer_factures_assurance_maladie', [{ chemin: 'retour', texte: RETOUR_DU_MESSAGE }])
    expect(rendu).toHaveLength(1)
    expect(md5(corpsDe(rendu[0].definition))).toBe(CORPS_DE_BOR3)
    expect(/do \$garde\$([\s\S]*?)\$garde\$/.exec(RETOUR_DU_MESSAGE)![1]).toContain(`is distinct from '${CORPS_DU_MESSAGE}'`)
    expect(/do \$fin\$([\s\S]*?)\$fin\$/.exec(RETOUR_DU_MESSAGE)![1]).toContain(`is distinct from '${CORPS_DE_BOR3}'`)
    const commentaire = /comment on function public\.importer_factures_assurance_maladie\(uuid, jsonb\) is\n {2}'(?:[^']|'')*';/
    expect(commentaire.exec(RETOUR_DU_MESSAGE)?.[0]).toBe(commentaire.exec(texteDeLaMigration)?.[0])
    expect(commentaire.exec(MIGRATION_DU_MESSAGE)?.[0]).toContain('sans registre de ses lots (restauré d\'\'une sauvegarde, ou purgé de ses empreintes')
    // Par l'outil : ni drop, ni truncate, ni delete, pas même en commentaire (l'outil les retient) ; ni barre oblique inverse,
    // ni retour chariot.
    for (const texte of [MIGRATION_DU_MESSAGE, RETOUR_DU_MESSAGE]) {
      expect(texte).not.toMatch(/\b(drop|truncate|delete)\b/i)
      expect(texte).not.toMatch(/[\\\r]/)
    }
  })

  it('les mots du module sont ceux du corps en base, l’un ou l’autre, le chemin par défaut compris ; le client « Banque » les lit tels quels', () => {
    expect(corpsDe(avant[0].definition)).toContain(ancien)
    expect(corpsDe(apres[0].definition)).toContain(neuf)
    expect(refusDuLotDUnImportSansRegistre('2026-11-14')).toBe(refusDuLotDUnImportSansRegistre('2026-11-14', MESSAGE_DE_L_IMPORT_APRES_LA_PURGE_EN_BASE))
    const mots = refusDuLotDUnImportSansRegistre('2024-03-15', true)
    expect(mots).toBe('Un lot de l\'envoi, créé le 15/03/2024, tombe dans la période d\'un import sans registre de ses lots : la base ne '
      + 'peut pas dire s\'il y est déjà, et un lot ne s\'importe pas deux fois. Si cet import a été restauré d\'une sauvegarde, qui ne '
      + 'porte pas ce registre, il se retire, puis tous ses bordereaux se réimportent ; si ses empreintes ont été purgées, ses '
      + 'exercices validés depuis un an au moins, il garde sa période, qui n\'accepte plus de lot.')
    // Le remède d'hier ne se dit plus sans condition ; aucun mot du cabinet (le client « Banque » lit le refus tel que la base le rend).
    expect(mots).not.toContain('le retirer d\'abord')
    for (const enBase of [false, true]) expect(motsDuCabinet(refusDuLotDUnImportSansRegistre('2024-03-15', enBase))).toEqual([])
  })

  it('les essais attendent les mots du corps en base : l’étape 30 du facturé, l’un ou l’autre ; les étapes 17 à 19 des purges, après la purge', () => {
    for (const empreinte of [CORPS_DE_BOR3, CORPS_DU_MESSAGE]) {
      expect(ESSAI_DU_FACTURE, empreinte).toContain(`'${empreinte}'`)
      expect(ESSAI_DES_PURGES, empreinte).toContain(`'${empreinte}'`)
    }
    for (const enBase of [false, true]) {
      expect(ESSAI_DU_FACTURE).toContain(enLitteral(refusDuLotDUnImportSansRegistre('2026-11-14', enBase), '14/11/2026').replace('%', '{J-5fr}'))
      expect(ESSAI_DES_PURGES).toContain(enLitteral(refusDuLotDUnImportSansRegistre('2024-03-15', enBase), '15/03/2024').replace('%', '15/03/2024'))
    }
  })
})
