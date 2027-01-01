import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decoderLeFichier, decouperLeFichier, tableauDuFichier } from './contactsImportFichier'
import {
  aLaFormeDUnEnTete,
  confrontationAuxPaiementsEnBase,
  genresDesColonnes,
  importAEnvoyer,
  lireLesPaiements,
  paiementsInseres,
  periodeDeLImport,
  PAIEMENTS_ASSURANCE_MALADIE_PREVUS,
  REFUS_DE_LA_FONCTION,
  REFUS_DE_L_IMPORT,
  refusAvantLEnvoi,
  refusDeLImport,
  refusDuConflit,
  refusDuReglage,
  statutDe,
  type ImportAEnvoyer,
  type PaiementAgrege,
  type ReglageDesColonnes,
} from './paiementsAssuranceMaladie'

// LES PAIEMENTS DE L'ASSURANCE MALADIE (conception 53, NOE1 et NOE2) : la lecture d'un export fabriqué — des noms, des NIR,
// des dates de naissance et de soins, des numéros de facture, de lot et de virement MANIFESTEMENT FAUX — dont rien d'autre
// que des agrégats ne sort ; les refus de la base, confrontés au texte de la migration préparée et redits sous ses mots ;
// l'essai de la base : supabase/essais/paiementsAssuranceMaladie.sql, sur une réplique.

const MIGRATION = 'supabase/schema/20261120110000_paiements_assurance_maladie.sql'
const RETOUR = 'supabase/preparees/retour/20261116191100_retour_paiements_assurance_maladie.sql'
const ESSAI = 'supabase/essais/paiementsAssuranceMaladie.sql'
const texteDeLaMigration = readFileSync(resolve(process.cwd(), MIGRATION), 'utf8')

// ── Un export FICTIF du suivi des factures en tiers payant (aucune donnée réelle) ──────────────────────────────────────
// Ce qui ne doit JAMAIS sortir de la lecture : chaque valeur de patient, de facture, de lot et de virement.
const SECRETS = [
  'DUPONT-ESSAI', 'Jeannine', 'MARTIN-FICTIF', 'LEFAUX', 'BIDON', 'TEST Jean', 'ESSAI Léa',
  '2 99 99 99 999 999', '299999999999', '12/03/1985', '1985-03-12', '01/07/1950', '1950', '30/12/2001',
  '28/10/2026', '2026-10-28', '29/10/2026', '2026-10-29', '30/10/2026', '2026-10-30',
  'F-7788', '778801', 'L-4455', '445501', 'VIR CPAM', '0099887766', 'douze', 'Payée', 'Rejetée', 'En attente',
]
const EXPORT = [
  'N° facture;N° lot;Nom du patient;NIR;Date de naissance;Date des soins;Journée comptable;Régime;Caisse;Montant AMO;Statut AMO;Montant AMC;Statut AMC;Référence du virement',
  'F-778801;L-445501;DUPONT-ESSAI Jeannine;2 99 99 99 999 999 01;12/03/1985;28/10/2026;02/11/2026;01;691;26,50;Payée;7,90;Payée;VIR CPAM 0099887766261102',
  'F-778802;L-445501;MARTIN-FICTIF Paul;1 99 99 99 999 999 02;01/07/1950;28/10/2026;02/11/2026;01;691;19,00;Payée;;;VIR CPAM 0099887766261102',
  'F-778803;L-445502;LEFAUX Zoé;2 99 99 99 999 999 03;30/12/2001;29/10/2026;03/11/2026;01;691;-5,00;Payée;;;VIR CPAM 0099887766261103',
  'F-778804;L-445502;BIDON Marc;1 99 99 99 999 999 04;05/05/1977;29/10/2026;03/11/2026;01;691;12,00;Rejetée;3,00;Rejetée;',
  'F-778805;L-445503;ESSAI Léa;2 99 99 99 999 999 05;14/02/1990;30/10/2026;04/11/2026;01;691;douze;Payée;;;VIR CPAM 0099887766261104',
  'F-778806;L-445503;TEST Jean;1 99 99 99 999 999 06;20/09/1960;30/10/2026;04/11/2026;01;691;30,00;En attente;;;',
  'F-778807;L-445504;DUPONT-ESSAI Jeannine;2 99 99 99 999 999 01;12/03/1985;31/10/2026;LEFAUX;01;691;9,00;Payée;;;',
  '',
].join('\r\n')

// Les colonnes, par leur rang dans l'en-tête : les seules que le réglage nomme.
const REGLAGE: ReglageDesColonnes = {
  parts: [
    { part: 'obligatoire', journee: 6, montant: 9, statut: 10, regime: 7, caisse: 8 },
    { part: 'complementaire', journee: 6, montant: 11, statut: 12, regime: 7, caisse: 8 },
  ],
}

function lignesDuFichier(texte: string) {
  const decode = decoderLeFichier(new TextEncoder().encode(texte), 'client')
  if ('refus' in decode) throw new Error(decode.refus)
  const decoupe = decouperLeFichier(decode.texte, ';', 'client')
  if ('refus' in decoupe) throw new Error(decoupe.refus)
  return tableauDuFichier(decoupe.enregistrements, true)
}

const paiement = (p: Partial<PaiementAgrege> = {}): PaiementAgrege => ({
  date_journee_comptable: '2026-11-02', regime: 1, caisse: 691, organisme_complementaire: null, part: 'obligatoire',
  montant_centimes: 4550, regularisations_centimes: 0, nombre_de_factures: 2, ...p,
})
const importDe = (paiements: PaiementAgrege[], rejets: ImportAEnvoyer['rejets'] = { nombre: 2, montant_centimes: 1500 }): ImportAEnvoyer =>
  ({ version: 1, paiements, rejets })
const JOUR = '2026-11-16'

describe('la forme d’un en-tête : aucune cellule faite de chiffres sans lettre', () => {
  it('un en-tête de noms ; une ligne de données (date, montant, numéro, code) ; les bords', () => {
    expect(aLaFormeDUnEnTete(['N° facture', 'Nom du patient', 'NIR', 'Journée comptable', 'Caisse', 'Montant AMO 2026', ''])).toBe(true)
    // Une ligne FABRIQUÉE, des valeurs manifestement fausses : le nom seul ressemblerait à un nom de colonne, pas la ligne.
    expect(aLaFormeDUnEnTete(['F-778801', 'DUPONT-ESSAI Jeannine', '2 99 99 99 999 999 01', '02/11/2026', '691', '26,50', 'Payée'])).toBe(false)
    for (const valeur of ['02/11/2026', '2026-11-02', '26,50', '-12.00 €', '691', '2026', '1 234,56']) expect(aLaFormeDUnEnTete(['Nom', valeur]), valeur).toBe(false)
    expect(aLaFormeDUnEnTete([])).toBe(false)
    expect(aLaFormeDUnEnTete(['', '  '])).toBe(false)
    expect(aLaFormeDUnEnTete(['Écart (%)', 'Part RO'])).toBe(true)
  })
})

describe('le drapeau et les fichiers de la migration', () => {
  it('levé, la migration dans l’export (en production depuis le 20/11/2026), son retour et son essai à côté, plus rien de préparé', () => {
    expect(PAIEMENTS_ASSURANCE_MALADIE_PREVUS).toBe(true)
    for (const f of [MIGRATION, RETOUR, ESSAI]) expect(existsSync(resolve(process.cwd(), f))).toBe(true)
    expect(existsSync(resolve(process.cwd(), 'supabase/preparees/20261116191000_paiements_assurance_maladie.sql'))).toBe(false)
  })
})

describe('les mots de la base, au caractère près', () => {
  const sql = (s: string) => s.replace(/''/g, '\'')
  it('les sept constantes du refus sont celles de `refus_de_l_import_assurance_maladie`, dans son ordre', () => {
    const constantes = [...texteDeLaMigration.matchAll(/c_(\w+) constant text := '((?:[^']|'')*)';/g)].map((m) => [m[1], sql(m[2])])
    expect(constantes).toEqual([
      ['forme', REFUS_DE_L_IMPORT.forme], ['nombre', REFUS_DE_L_IMPORT.nombre], ['paiement', REFUS_DE_L_IMPORT.paiement],
      ['a_venir', REFUS_DE_L_IMPORT.aVenir], ['coherence', REFUS_DE_L_IMPORT.coherence], ['doublon', REFUS_DE_L_IMPORT.doublon],
      ['rejets', REFUS_DE_L_IMPORT.rejets],
    ])
  })

  it('les refus des deux fonctions, et le conflit sous sa journée', () => {
    for (const mots of Object.values(REFUS_DE_LA_FONCTION)) {
      expect(texteDeLaMigration).toContain(`'${mots.replace(/'/g, '\'\'')}'`)
    }
    expect(refusDuConflit('2026-11-02')).toBe('Un paiement de l\'import est déjà en base avec d\'autres chiffres (la journée comptable du 02/11/2026) : retirer d\'abord l\'import qui le porte.')
    expect(texteDeLaMigration).toContain('\'Un paiement de l\'\'import est déjà en base avec d\'\'autres chiffres (la journée comptable du %) : retirer d\'\'abord l\'\'import qui le porte.\'')
  })
})

describe('refusDeLImport redit la forme que la base exige, dans son ordre (les étapes 28 à 46 de l’essai)', () => {
  const bon = importDe([paiement(), paiement({ part: 'complementaire', montant_centimes: 790, nombre_de_factures: 1 }),
    paiement({ date_journee_comptable: '2026-11-03', regime: null, caisse: null, part: 'forfait', montant_centimes: 50000, nombre_de_factures: 0 }),
    paiement({ date_journee_comptable: '2026-11-04', montant_centimes: 900, regularisations_centimes: -100, nombre_de_factures: 1 })])
  const avec = (chemin: (string | number)[], valeur: unknown): unknown => {
    const copie = JSON.parse(JSON.stringify(bon)) as Record<string, unknown>
    let o: Record<string, unknown> = copie
    for (const c of chemin.slice(0, -1)) o = o[c] as Record<string, unknown>
    o[chemin[chemin.length - 1]] = valeur
    return copie
  }
  it.each([
    ['bien formé', bon, null],
    ['la version 2', avec(['version'], 2), REFUS_DE_L_IMPORT.forme],
    ['une clé de plus, un texte libre', { ...bon, note: 'texte libre' }, REFUS_DE_L_IMPORT.forme],
    ['des rejets dits par un nombre seul', avec(['rejets'], 3), REFUS_DE_L_IMPORT.forme],
    ['des rejets absents', { version: 1, paiements: bon.paiements }, REFUS_DE_L_IMPORT.forme],
    ['aucun paiement', avec(['paiements'], []), REFUS_DE_L_IMPORT.nombre],
    ['un paiement qui porte un nom', avec(['paiements', 0, 'nom'], 'DUPONT-ESSAI'), REFUS_DE_L_IMPORT.paiement],
    ['un organisme dit par un texte', avec(['paiements', 0, 'regime'], '01'), REFUS_DE_L_IMPORT.paiement],
    ['une part hors de la liste', avec(['paiements', 0, 'part'], 'autre'), REFUS_DE_L_IMPORT.paiement],
    ['une fraction de centime', avec(['paiements', 0, 'montant_centimes'], 4550.5), REFUS_DE_L_IMPORT.paiement],
    ['une régularisation positive', avec(['paiements', 0, 'regularisations_centimes'], 100), REFUS_DE_L_IMPORT.paiement],
    ['un jour qui n’existe pas', avec(['paiements', 0, 'date_journee_comptable'], '2026-02-30'), REFUS_DE_L_IMPORT.paiement],
    ['un 29 février d’une année commune', avec(['paiements', 0, 'date_journee_comptable'], '2025-02-29'), REFUS_DE_L_IMPORT.paiement],
    ['une journée d’avant 2000', avec(['paiements', 0, 'date_journee_comptable'], '1999-12-31'), REFUS_DE_L_IMPORT.paiement],
    ['une journée à venir', avec(['paiements', 0, 'date_journee_comptable'], '2026-11-17'), REFUS_DE_L_IMPORT.aVenir],
    ['un forfait qui paierait une facture', avec(['paiements', 2, 'nombre_de_factures'], 1), REFUS_DE_L_IMPORT.coherence],
    ['un paiement de factures qui n’en paie aucune', avec(['paiements', 0, 'nombre_de_factures'], 0), REFUS_DE_L_IMPORT.coherence],
    ['un paiement de rien', avec(['paiements', 2, 'montant_centimes'], 0), REFUS_DE_L_IMPORT.coherence],
    ['deux paiements de même clé', avec(['paiements', 1, 'part'], 'obligatoire'), REFUS_DE_L_IMPORT.doublon],
    ['un montant rejeté sans rejet', avec(['rejets', 'nombre'], 0), REFUS_DE_L_IMPORT.rejets],
    ['des rejets qui portent un texte', avec(['rejets', 'motif'], 'libellé du rejet'), REFUS_DE_L_IMPORT.rejets],
    ['des rejets non dits', avec(['rejets'], null), null],
    // L'organisme complémentaire (la migration amendée le 19/11/2026 : BOR-Q5 (B), BORQ5-Q1 (A) ; les étapes 66 à 70).
    ['la part complémentaire sous son organisme complémentaire', avec(['paiements', 1, 'organisme_complementaire'], 1234567890), null],
    ['un organisme complémentaire de dix chiffres, la borne', avec(['paiements', 1, 'organisme_complementaire'], 9999999999), null],
    ['un organisme complémentaire sur la part obligatoire', avec(['paiements', 0, 'organisme_complementaire'], 12345678), REFUS_DE_L_IMPORT.paiement],
    ['un organisme complémentaire sur un forfait', avec(['paiements', 2, 'organisme_complementaire'], 12345678), REFUS_DE_L_IMPORT.paiement],
    ['un organisme complémentaire de onze chiffres', avec(['paiements', 1, 'organisme_complementaire'], 10000000000), REFUS_DE_L_IMPORT.paiement],
    ['un organisme complémentaire nul (zéro)', avec(['paiements', 1, 'organisme_complementaire'], 0), REFUS_DE_L_IMPORT.paiement],
    ['un organisme complémentaire écrit en texte', avec(['paiements', 1, 'organisme_complementaire'], 'MUTUELLE ESSAI'), REFUS_DE_L_IMPORT.paiement],
    ['un paiement à sept clés, la forme d’avant l’amendement', (() => {
      const copie = JSON.parse(JSON.stringify(bon)) as { paiements: Record<string, unknown>[] }
      delete copie.paiements[0].organisme_complementaire
      return copie
    })(), REFUS_DE_L_IMPORT.paiement],
    // L'état des paiements de Télévitale (la recherche du 19/11/2026) : des lignes sans facture, des montants négatifs (60 à 65).
    ['une aide versée sans facture : un forfait, sous son organisme', avec(['paiements', 2, 'regime'], 1), null],
    ['un indu seul : une régularisation, sans facture', importDe([paiement({ montant_centimes: -1500, regularisations_centimes: -1500, nombre_de_factures: 0 })]), null],
    ['un net négatif : des factures payées et un indu qui l’emporte', importDe([paiement({ montant_centimes: -200, regularisations_centimes: -300, nombre_de_factures: 1 })]), null],
    ['un indu sur un forfait', importDe([paiement({ part: 'forfait', regime: null, caisse: null, montant_centimes: -4000, regularisations_centimes: -4000, nombre_de_factures: 0 })]), null],
    ['une somme positive sans facture sur la part obligatoire : c’est un forfait', importDe([paiement({ nombre_de_factures: 0 })]), REFUS_DE_L_IMPORT.coherence],
    ['un indu écrit en montant négatif sans régularisation', importDe([paiement({ montant_centimes: -1500, nombre_de_factures: 0 })]), REFUS_DE_L_IMPORT.coherence],
  ])('%s', (_, imp, attendu) => {
    expect(refusDeLImport(imp, JOUR)).toBe(attendu)
  })

  it('l’ordre de la base : le premier paiement fautif décide, sa forme avant sa journée, sa journée avant sa cohérence', () => {
    const deux = avec(['paiements', 0, 'date_journee_comptable'], '2026-11-17') as ImportAEnvoyer
    deux.paiements[1] = { ...deux.paiements[1], part: 'autre' as never }
    expect(refusDeLImport(deux, JOUR)).toBe(REFUS_DE_L_IMPORT.aVenir)
    const forfait = avec(['paiements', 2, 'nombre_de_factures'], 1) as ImportAEnvoyer
    forfait.paiements[2] = { ...forfait.paiements[2], date_journee_comptable: '2026-12-01' }
    expect(refusDeLImport(forfait, JOUR)).toBe(REFUS_DE_L_IMPORT.aVenir)
  })
})

describe('refusDeLImport rejuge le relevé de la base : deux cents imports fictifs tirés d’une graine fixe', () => {
  // Chaque cas a été jugé par `refus_de_l_import_assurance_maladie` sur une réplique portée à la migration (16/11/2026) ; le
  // module doit rendre le même refus, au caractère près, ou nul avec elle.
  const releve = JSON.parse(readFileSync(resolve(process.cwd(), 'src/lib/paiementsAssuranceMaladie.releve.json'), 'utf8')) as
    { jour: string; cas: { import: unknown; refus: string | null }[] }
  it('chaque refus de la base est celui du module, et chaque issue du refus y paraît', () => {
    expect(releve.cas.length).toBeGreaterThanOrEqual(200)
    const ecarts = releve.cas.filter((c) => refusDeLImport(c.import, releve.jour) !== c.refus)
    expect(ecarts).toEqual([])
    const issues = new Set(releve.cas.map((c) => c.refus))
    for (const mots of [...Object.values(REFUS_DE_L_IMPORT), null]) expect(issues).toContain(mots)
  })
})

describe('le conflit et « rien de neuf », avant le clic (les étapes 23 à 25 de l’essai)', () => {
  const premier = importDe([paiement(), paiement({ date_journee_comptable: '2026-11-03' })])
  it('un même fichier : rien de neuf ; une journée de plus : un paiement nouveau ; d’autres chiffres : la journée nommée', () => {
    expect(refusAvantLEnvoi(premier, JOUR, premier.paiements)).toBe(REFUS_DE_LA_FONCTION.rienDeNeuf)
    const plus = importDe([...premier.paiements, paiement({ date_journee_comptable: '2026-11-04' })])
    expect(confrontationAuxPaiementsEnBase(plus, premier.paiements)).toEqual({ conflit: null, nouveaux: 1, dejaImportes: 2 })
    expect(refusAvantLEnvoi(plus, JOUR, premier.paiements)).toBeNull()
    const autre = importDe([paiement({ date_journee_comptable: '2026-11-03', montant_centimes: 4551 }), paiement({ montant_centimes: 4551 })])
    expect(refusAvantLEnvoi(autre, JOUR, premier.paiements)).toBe(refusDuConflit('2026-11-02'))
  })
  it('deux organismes non dits se heurtent, comme sous `nulls not distinct`', () => {
    const sans = paiement({ regime: null, caisse: null })
    expect(confrontationAuxPaiementsEnBase(importDe([sans]), [sans]).nouveaux).toBe(0)
    expect(confrontationAuxPaiementsEnBase(importDe([sans]), [paiement()]).nouveaux).toBe(1)
  })
  it('l’organisme complémentaire est de la clé : nommé, il ne heurte ni le non dit ni un autre (étapes 66, 71 et 72)', () => {
    const nonDit = paiement({ part: 'complementaire', montant_centimes: 790, nombre_de_factures: 1 })
    const nomme = { ...nonDit, organisme_complementaire: 1234567890 }
    expect(confrontationAuxPaiementsEnBase(importDe([nomme]), [nonDit])).toEqual({ conflit: null, nouveaux: 1, dejaImportes: 0 })
    expect(refusAvantLEnvoi(importDe([{ ...nomme, montant_centimes: 791 }]), JOUR, [nonDit, nomme])).toBe(refusDuConflit('2026-11-02'))
    expect(refusAvantLEnvoi(importDe([nonDit, nomme, { ...nomme, organisme_complementaire: 1234567891, montant_centimes: 999 }]), JOUR, [nonDit, nomme]))
      .toBeNull()
  })
})

describe('la période d’un import : ses seuls paiements insérés (NOE4R-Q1 (A), la migration `periode_des_imports_assurance_maladie`)', () => {
  // La migration se lit là où elle est : préparée, ou rangée dans l'export le jour de son application — rangée depuis le
  // 28/11/2026 (262, par l'outil ; préparée sous 20261127215000).
  const q1 = ['preparees', 'schema'].map((d) => resolve(process.cwd(), `supabase/${d}`))
    .flatMap((d) => readdirSync(d).filter((n) => /^\d{14}_periode_des_imports_assurance_maladie\.sql$/.test(n)).map((n) => `${d}/${n}`))
  const texteQ1 = q1.length === 1 ? readFileSync(q1[0], 'utf8') : ''
  const corpsDe = (texte: string) => {
    const debut = texte.indexOf('function public.importer_paiements_assurance_maladie(p_dossier_id uuid, p_import jsonb)')
    const ouverture = texte.indexOf('$$', debut) + 2
    return texte.slice(ouverture, texte.indexOf('$$', ouverture))
  }
  const insertionDe = (corps: string) => corps.slice(corps.indexOf('insert into public.imports_assurance_maladie'),
    corps.indexOf('returning * into v_import'))

  it('la migration est à un seul endroit ; elle écrit la période sur les seuls paiements que l’import insère, ses rejets ceux du fichier', () => {
    expect(q1).toHaveLength(1)
    const insertion = insertionDe(corpsDe(texteQ1))
    expect(insertion).toContain('min((e ->> \'date_journee_comptable\')::date), max((e ->> \'date_journee_comptable\')::date)')
    // Le filtre de la période est celui de l'insertion des paiements : les clés qu'aucun paiement en base ne porte.
    const filtre = insertion.slice(insertion.indexOf('where not exists (')).trimEnd()
    expect(filtre.length).toBeGreaterThan(100)
    const insertionDesPaiements = corpsDe(texteQ1).slice(corpsDe(texteQ1).indexOf('insert into public.paiements_assurance_maladie'))
    expect(insertionDesPaiements).toContain(filtre)
    expect(insertion).toContain('(p_import #>> \'{rejets,nombre}\')::numeric::integer, (p_import #>> \'{rejets,montant_centimes}\')::numeric::bigint')
    // Hier (l'export de NOE3), la période se prenait sur tout le fichier : l'insertion de l'import n'avait aucun filtre.
    expect(insertionDe(corpsDe(texteDeLaMigration))).not.toContain('where not exists')
  })

  it('rangée sous sa version d’historique, texte inchangé (262, par l’outil)', () => {
    expect(q1.map((c) => c.replace(/^.*\/supabase\//, ''))).toEqual(['schema/20261128112518_periode_des_imports_assurance_maladie.sql'])
    // L'empreinte de la ligne d'historique, sans le saut de ligne final : celle que la production rend.
    const sansFin = texteQ1.replace(/\n$/, '')
    expect(sansFin.length).toBe(13797)
    expect(createHash('md5').update(sansFin).digest('hex')).toBe('7cc09cb0d5836d4b1338624f007ed983')
  })

  it('un import qui n’insère rien se refuse toujours, AVANT l’écriture de l’import ; les refus d’hier sont les mêmes, sous les mêmes mots', () => {
    const corps = corpsDe(texteQ1)
    expect(corps.indexOf(`'${REFUS_DE_LA_FONCTION.rienDeNeuf.replace(/'/g, '\'\'')}'`)).toBeGreaterThan(0)
    expect(corps.indexOf(`'${REFUS_DE_LA_FONCTION.rienDeNeuf.replace(/'/g, '\'\'')}'`)).toBeLessThan(corps.indexOf('insert into public.imports_assurance_maladie'))
    for (const mots of [REFUS_DE_LA_FONCTION.acces, REFUS_DE_LA_FONCTION.exerciceValide]) {
      expect(corps).toContain(`'${mots.replace(/'/g, '\'\'')}'`)
    }
    expect(corps).toContain('\'Un paiement de l\'\'import est déjà en base avec d\'\'autres chiffres (la journée comptable du %) : retirer d\'\'abord l\'\'import qui le porte.\'')
    // Hors de la période, le corps est celui d'hier, à l'octet : ses commentaires ôtés, et le filtre de la période ôté, il
    // redonne celui de l'export de NOE3.
    const sansCommentaires = (c: string) => c.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
    const insertion = insertionDe(corps)
    const filtre = insertion.slice(insertion.lastIndexOf('\n', insertion.indexOf('where not exists ('))).trimEnd()
    // Le filtre ôté de l'insertion de l'IMPORT seulement : le même texte filtre aussi le compte des nouveaux et l'insertion des
    // paiements, qui restent.
    const nouveau = sansCommentaires(corps)
    const ici = nouveau.indexOf('insert into public.imports_assurance_maladie')
    expect(nouveau.slice(0, ici) + nouveau.slice(ici).replace(filtre, '')).toBe(sansCommentaires(corpsDe(texteDeLaMigration)))
  })

  it('`periodeDeLImport` redit la règle : les journées des seuls paiements insérés, nulle quand il n’y en a aucun', () => {
    const premier = importDe([paiement(), paiement({ date_journee_comptable: '2026-11-03' }), paiement({ date_journee_comptable: '2026-11-04' })])
    expect(periodeDeLImport(premier, [])).toEqual({ du: '2026-11-02', au: '2026-11-04' })
    // Les extrêmes déjà en base, une journée neuve au milieu : la journée neuve seule (la période d'hier : du 02 au 04).
    const milieu = importDe([paiement(), paiement({ date_journee_comptable: '2026-11-03' }), paiement({ date_journee_comptable: '2026-11-04' })])
    expect(periodeDeLImport(milieu, [paiement(), paiement({ date_journee_comptable: '2026-11-04' })])).toEqual({ du: '2026-11-03', au: '2026-11-03' })
    expect(paiementsInseres(milieu, [paiement(), paiement({ date_journee_comptable: '2026-11-04' })]).map((p) => p.date_journee_comptable)).toEqual(['2026-11-03'])
    // Tout déjà en base : aucune période — la base refuse (« rien de neuf ») au lieu d'écrire un import sans période.
    expect(periodeDeLImport(premier, premier.paiements)).toBeNull()
    expect(refusAvantLEnvoi(premier, JOUR, premier.paiements)).toBe(REFUS_DE_LA_FONCTION.rienDeNeuf)
  })
})

describe('la lecture d’un export fabriqué : des agrégats, et rien d’autre', () => {
  const { colonnes, lignes } = lignesDuFichier(EXPORT)
  const lecture = lireLesPaiements(lignes, REGLAGE)

  it('les agrégats par journée comptable, organisme et part ; les rejets ; la période', () => {
    expect(colonnes).toHaveLength(14)
    expect(lecture.paiements).toEqual([
      paiement({ part: 'complementaire', montant_centimes: 790, nombre_de_factures: 1 }),
      paiement({ montant_centimes: 4550, nombre_de_factures: 2 }),
      paiement({ date_journee_comptable: '2026-11-03', montant_centimes: -500, regularisations_centimes: -500, nombre_de_factures: 0 }),
    ])
    expect(lecture.rejets).toEqual({ nombre: 2, montant_centimes: 1500 })
    expect(lecture.periode).toEqual({ du: '2026-11-02', au: '2026-11-03' })
    expect(lecture.lignes).toBe(7)
  })

  it('ce qui n’est pas sûr s’écarte et se compte, sous sa ligne et sa raison — jamais zéro, jamais la valeur', () => {
    expect(lecture.ecartees).toEqual([
      { ligne: 6, part: 'obligatoire', raison: 'montant' },
      { ligne: 8, part: 'obligatoire', raison: 'journee' },
    ])
    expect(lecture.enAttente).toBe(1)
    expect(lecture.sansMontant).toBe(5)
  })

  it('AUCUNE valeur de patient, de facture, de lot ni de virement ne sort de la lecture, ni de l’import qui part', () => {
    const sortie = JSON.stringify({ lecture, envoi: importAEnvoyer(lecture), genres: genresDesColonnes(lignes, colonnes.length) })
    for (const secret of SECRETS) expect(sortie, secret).not.toContain(secret)
    // Les seules dates qui sortent sont des journées comptables du fichier.
    expect([...new Set(sortie.match(/\d{4}-\d{2}-\d{2}/g))].sort()).toEqual(['2026-11-02', '2026-11-03'])
  })

  it('l’import qui part a la forme que la base accepte, et ses huit clés seulement — l’organisme complémentaire non dit', () => {
    const envoi = importAEnvoyer(lecture)
    expect(envoi).not.toBeNull()
    expect(refusDeLImport(envoi, JOUR)).toBeNull()
    expect(Object.keys(envoi!.paiements[0]).sort()).toEqual(['caisse', 'date_journee_comptable', 'montant_centimes',
      'nombre_de_factures', 'organisme_complementaire', 'part', 'regime', 'regularisations_centimes'])
    expect(envoi!.paiements.every((p) => p.organisme_complementaire === null)).toBe(true)
    expect(importAEnvoyer(lireLesPaiements([], REGLAGE))).toBeNull()
  })

  // noemie-lecture#1 (relecture adverse du 26/12/2026) : une colonne de statut PARTAGÉE entre les deux parts comptait un rejet, ou une
  // part en attente, pour la part qui n'a aucun montant. Une part sans montant écrit est sans montant, quel que soit le statut ; un
  // rejet à 0 € écrit reste un rejet.
  it('une colonne de statut partagée : la part sans montant écrit ne compte ni rejet ni attente ; un rejet à 0 € écrit reste compté', () => {
    const partage: ReglageDesColonnes = { parts: [{ ...REGLAGE.parts[0] }, { ...REGLAGE.parts[1], statut: 10 }] }
    const ligne = (n: number, amo: string, statut: string, amc: string) => ({
      ligne: n, cellules: ['', '', '', '', '', '', '02/11/2026', '01', '691', amo, statut, amc, '', ''],
    })
    const lue = lireLesPaiements([
      ligne(2, '12,00', 'Rejetée', ''),
      ligne(3, '30,00', 'En attente', ''),
      ligne(4, '0,00', 'Rejetée', '0'),
      ligne(5, '', 'Rejetée', '4,00'),
    ], partage)
    // Rejets : 12,00 € (ligne 2), 0 € et 0 € écrits (ligne 4), 4,00 € (ligne 5) — jamais la part complémentaire vide des lignes 2 et 3,
    // ni la part obligatoire vide de la ligne 5.
    expect(lue.rejets).toEqual({ nombre: 4, montant_centimes: 1600 })
    expect(lue.enAttente).toBe(1)
    expect(lue.sansMontant).toBe(3)
    expect(lue.paiements).toEqual([])
    expect(lue.ecartees).toEqual([])
    // Une colonne de statut PROPRE à chaque part garde la règle d'hier : le statut écrit de la part est le sien, montant vide ou non.
    const propre = lireLesPaiements([{ ligne: 2, cellules: ['', '', '', '', '', '', '02/11/2026', '01', '691', '12,00', 'Rejetée', '', 'Rejetée', ''] }], REGLAGE)
    expect(propre.rejets).toEqual({ nombre: 2, montant_centimes: 1200 })
    expect(propre.sansMontant).toBe(0)
  })

  it('sans colonne de statut, les rejets ne sont pas dits (nuls, jamais zéro) et toute part lue est payée', () => {
    const sansStatut = lireLesPaiements(lignes, { parts: [{ ...REGLAGE.parts[0], statut: null }] })
    expect(sansStatut.rejets).toBeNull()
    expect(sansStatut.paiements.map((p) => [p.date_journee_comptable, p.montant_centimes, p.nombre_de_factures])).toEqual([
      ['2026-11-02', 4550, 2], ['2026-11-03', 700, 1], ['2026-11-04', 3000, 1],
    ])
  })

  it('un organisme qui n’est pas un code en chiffres écarte la part ; sans colonne d’organisme, il n’est pas dit', () => {
    const mauvais = lireLesPaiements(lignes, { parts: [{ ...REGLAGE.parts[0], regime: 2 }] })
    expect(mauvais.paiements).toEqual([])
    expect(new Set(mauvais.ecartees.map((e) => e.raison))).toEqual(new Set(['organisme', 'montant', 'journee']))
    const sansOrganisme = lireLesPaiements(lignes, { parts: [{ ...REGLAGE.parts[0], regime: null, caisse: null }] })
    expect(sansOrganisme.paiements.every((p) => p.regime === null && p.caisse === null)).toBe(true)
  })

  it('le genre des colonnes, sans une valeur : la journée, les montants, les codes, les statuts', () => {
    const genres = genresDesColonnes(lignes, colonnes.length)
    expect(genres[5]).toMatchObject({ date: true, montant: false })
    expect(genres[6]).toMatchObject({ date: false })
    expect(genres[7]).toMatchObject({ code: true, montant: true, date: false })
    expect(genres[9]).toMatchObject({ montant: false, date: false })
    expect(genres[10]).toMatchObject({ statut: true })
    expect(genres[11]).toMatchObject({ montant: true })
    expect(genres[2]).toMatchObject({ date: false, montant: false, code: false, statut: false, vide: false })
  })
})

describe('le réglage et les statuts', () => {
  it('une ou deux parts, différentes, dans le fichier, une colonne par usage', () => {
    expect(refusDuReglage(REGLAGE, 14)).toBeNull()
    expect(refusDuReglage({ parts: [] }, 14)).toMatch(/une part au moins/)
    expect(refusDuReglage({ parts: [REGLAGE.parts[0], REGLAGE.parts[0]] }, 14)).toMatch(/qu’une fois/)
    expect(refusDuReglage({ parts: [{ ...REGLAGE.parts[0], montant: 14 }] }, 14)).toMatch(/pas dans le fichier/)
    expect(refusDuReglage({ parts: [{ ...REGLAGE.parts[0], statut: 9 }] }, 14)).toMatch(/qu’à un usage/)
  })
  it('relecture du 27/11/2026 : la colonne du montant d’une part ne sert pas à l’autre — chaque facture se compterait deux fois', () => {
    const doublee: ReglageDesColonnes = { parts: [REGLAGE.parts[0], { ...REGLAGE.parts[1], montant: REGLAGE.parts[0].montant }] }
    expect(refusDuReglage(doublee, 14)).toBe('La colonne du montant d’une part ne sert pas à l’autre part : chaque somme se compterait deux fois.')
    // La journée, le statut et l'organisme se partagent entre les parts (le même fichier les porte une fois) : rien ne change.
    expect(refusDuReglage(REGLAGE, 14)).toBeNull()
  })
  it('une liste fermée, sans casse ni accents ; un mot inconnu n’est rien', () => {
    expect(['Payée', 'PAYE', ' réglée ', 'Rejetée', 'refus', 'En  attente', 'Traitement caisse'].map(statutDe))
      .toEqual(['payee', 'payee', 'payee', 'rejetee', 'rejetee', 'en_attente', 'en_attente'])
    expect(statutDe('DUPONT-ESSAI')).toBeNull()
    expect(statutDe('')).toBeNull()
  })
})

describe('Filet du 01/01/2027 — la lecture des paiements de l’assurance maladie (filet-noemie-lecture#1 à #4)', () => {
  // Une ligne de l'export réduite aux colonnes que la part obligatoire de REGLAGE nomme (journée 6, régime 7, caisse 8, montant 9,
  // statut 10) : aucune valeur de patient, de facture ni de lot.
  const ligneDe = (n: number, regime: string, caisse: string, montant: string) => ({
    ligne: n, cellules: ['', '', '', '', '', '', '02/11/2026', regime, caisse, montant, 'Payée', '', '', ''],
  })
  const obligatoireSeule: ReglageDesColonnes = { parts: [REGLAGE.parts[0]] }

  it('#1 deux régimes d’une même caisse, un même jour : deux agrégats, et ni doublon ni « déjà importé »', () => {
    // Le régime 02 sous la caisse 691 n'est pas le régime 01 de la même caisse : 26,50 € et 19,00 € restent à part.
    expect(refusDeLImport(importDe([paiement(), paiement({ regime: 2 })]), JOUR)).toBeNull()
    const lue = lireLesPaiements([ligneDe(2, '01', '691', '26,50'), ligneDe(3, '02', '691', '19,00')], obligatoireSeule)
    expect(lue.paiements).toEqual([
      paiement({ montant_centimes: 2650, nombre_de_factures: 1 }),
      paiement({ regime: 2, montant_centimes: 1900, nombre_de_factures: 1 }),
    ])
    expect(lue.ecartees).toEqual([])
    // Face à la base qui porte le régime 01, le paiement du régime 02 est nouveau, pas un paiement déjà importé.
    expect(confrontationAuxPaiementsEnBase(importDe([paiement({ regime: 2 })]), [paiement()]))
      .toEqual({ conflit: null, nouveaux: 1, dejaImportes: 0 })
  })

  it('#2 une caisse illisible (vide, « 69A », quatre chiffres) écarte la part sous la raison « organisme »', () => {
    for (const caisse of ['', '69A', '6910']) {
      const lue = lireLesPaiements([ligneDe(2, '01', caisse, '26,50')], obligatoireSeule)
      expect(lue.paiements, caisse).toEqual([])
      expect(lue.ecartees, caisse).toEqual([{ ligne: 2, part: 'obligatoire', raison: 'organisme' }])
    }
  })

  it('#3 même montant, mais un autre nombre de factures ou d’autres régularisations : le conflit, jamais « rien de neuf »', () => {
    for (const autre of [paiement({ nombre_de_factures: 3 }), paiement({ regularisations_centimes: -100 })]) {
      const imp = importDe([autre])
      expect(refusDeLImport(imp, JOUR)).toBeNull()
      expect(confrontationAuxPaiementsEnBase(imp, [paiement()])).toEqual({ conflit: '2026-11-02', nouveaux: 0, dejaImportes: 1 })
      expect(refusAvantLEnvoi(imp, JOUR, [paiement()])).toBe(refusDuConflit('2026-11-02'))
    }
  })

  it('#4 une seule part sur deux porte un statut : les rejets de cette part sont dits, pas tus', () => {
    // Dans l'EXPORT, la seule part obligatoire « Rejetée » est l'AMO de 12,00 € ; l'AMC de 3,00 € de la même ligne, sans colonne
    // de statut, est lue payée.
    const { lignes } = lignesDuFichier(EXPORT)
    const lue = lireLesPaiements(lignes, { parts: [REGLAGE.parts[0], { ...REGLAGE.parts[1], statut: null }] })
    expect(lue.rejets).toEqual({ nombre: 1, montant_centimes: 1200 })
  })
})
