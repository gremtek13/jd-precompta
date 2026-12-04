import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { ANNEE_DU_FEC_FICTIF, composerLeFecFictif, type FecFictif } from '../test/fecFictif'
import { moisDeLExercice, restreindreALaPeriode } from './exportParPeriode'
import {
  ANNEE_MAX, ANNEE_MIN, attentionsDuJournal, COLONNES_DU_JOURNAL_DES_EXPORTS, COLONNES_HORS_DE_L_EMPREINTE, ECRITURES_MAX,
  empreinteDesLignes, EXPORT_NOTE, exportNoteLisible, exportsQuiRecoupent, JOURNAL_DES_EXPORTS_PREVU, lignesDeLEmpreinte, LIGNES_MAX,
  LOGICIELS_DU_JOURNAL, noteDeLExport, phraseDejaExportee, phraseDeLExportNonNote, phraseDuChangement, quiAExporte, REFUS_DE_LA_BASE,
  refusDeLaNote, SHA256_HEX, sha256Hex, TABLES_DU_JOURNAL_DES_EXPORTS, type LectureDuJournal, type NoteDUnExport,
} from './journalDesExports'
import { mettreEnFormePourAcd, PROFILS_D_EXPORT, REGLAGES_PROPOSES_ACD } from './profilsDExport'
import { LOGICIELS_DES_REGLAGES } from './reglagesDExport'
import type { ExportVersUnLogiciel } from './types'

// LE JOURNAL DES EXPORTS VERS UN LOGICIEL COMPTABLE (EXP-Q3 (A)) : le module confronté au texte de la migration préparée — ses
// refus sous leurs mots, dans leur ordre et sous leurs codes, sa liste fermée des logiciels (celle des réglages gardés), ses
// bornes, ses colonnes —, son retour (les deux corps à leur empreinte), et ce que le module en fait : l'empreinte des lignes
// (les colonnes écartées, la période, les à-nouveaux, le tri, un FEC qui ne se relit pas), les lignes qu'elle retient égales à
// celles qui partent, la note composée et ses refus avant l'appel, le recoupement des périodes, les mots de l'écran. Les essais
// de la base : supabase/essais/exportsVersUnLogiciel.sql (une réplique) ; l'écran : ExportVersUnLogiciel.test.tsx.

function fichiersDe(dossier: string, motif: RegExp): string[] {
  const chemin = resolve(process.cwd(), dossier)
  return existsSync(chemin) ? readdirSync(chemin).filter((n) => motif.test(n)).map((n) => `${dossier}/${n}`) : []
}

// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique, texte inchangé : le test la trouve où elle est — un seul fichier en tout —, et juge le drapeau contre ce lieu.
const NOM_DE_LA_MIGRATION = /^\d{14}_exports_vers_un_logiciel\.sql$/
const PREPAREES = fichiersDe('supabase/preparees', NOM_DE_LA_MIGRATION)
const DANS_L_EXPORT = fichiersDe('supabase/schema', NOM_DE_LA_MIGRATION)
const MIGRATION = [...PREPAREES, ...DANS_L_EXPORT][0]
const RETOUR = 'supabase/preparees/retour/20261204210100_retour_exports_vers_un_logiciel.sql'
const ESSAI = 'supabase/essais/exportsVersUnLogiciel.sql'
const REGLAGES = fichiersDe('supabase/schema', /^\d{14}_reglages_d_export\.sql$/)[0]
const lire = (f: string) => readFileSync(resolve(process.cwd(), f), 'utf8')
const texte = lire(MIGRATION)
const retour = lire(RETOUR)

/** Le corps d'une fonction d'une migration, tel que la base le garde (`prosrc`). */
function corpsDe(nom: string, dans: string = texte): string {
  const m = new RegExp(String.raw`create function public\.${nom}\([^)]*\)[\s\S]*?\bas (\$\w*\$)([\s\S]*?)\1`, 'i').exec(dans)
  if (!m) throw new Error(`la fonction ${nom} est introuvable dans la migration`)
  return m[2]
}

describe('le drapeau et les fichiers de la migration', () => {
  it('une seule migration, préparée tant que le drapeau est baissé, dans l’export une fois levé ; son retour et son essai à côté', () => {
    expect([...PREPAREES, ...DANS_L_EXPORT]).toHaveLength(1)
    expect(DANS_L_EXPORT).toHaveLength(JOURNAL_DES_EXPORTS_PREVU ? 1 : 0)
    expect(PREPAREES).toHaveLength(JOURNAL_DES_EXPORTS_PREVU ? 0 : 1)
    for (const f of [RETOUR, ESSAI]) expect(existsSync(resolve(process.cwd(), f)), f).toBe(true)
    expect(TABLES_DU_JOURNAL_DES_EXPORTS).toEqual(['exports_vers_un_logiciel'])
  })

  it('aucune branche client, aucun mot que l’outil d’application retient, ni barre oblique inverse ni retour chariot', () => {
    expect(texte).not.toMatch(/client_du_dossier|droits_sur_le_dossier|gere_les_ventes|gere_la_banque|memberships/)
    expect(texte).not.toMatch(/\bdelete\s+from\b|\bdrop\b|\btruncate\b/i)
    expect(texte).not.toContain('\\')
    expect(texte).not.toContain('\r')
    // La lecture : le cabinet du dossier seul ; l'écriture : la fonction et la réinsertion du super-administrateur.
    expect(texte).toMatch(/create\s+policy\s+exports_vers_un_logiciel_lecture\s+on\s+public\.exports_vers_un_logiciel\s+for\s+select\s+to\s+authenticated\s+using\s+\(public\.admin_du_dossier\(dossier_id\)\);/i)
    expect(texte).toMatch(/create\s+policy\s+exports_vers_un_logiciel_restauration\s+on\s+public\.exports_vers_un_logiciel\s+for\s+insert\s+to\s+authenticated\s+with\s+check\s+\(public\.is_super_admin\(\)\);/i)
    expect(texte.match(/^create\s+policy\s/gim)).toHaveLength(2)
    expect(texte).not.toMatch(/for\s+(update|delete|all)\s+to\s+authenticated\s+using\s+\(public\.admin/i)
  })
})

describe('les refus de la base, redits sous leurs mots, dans leur ordre et sous leurs codes', () => {
  const code = (mots: string, dans: string) =>
    new RegExp(`'${mots.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'\\s+using errcode = '(\\d{5})'`).exec(dans)?.[1]

  it('chaque refus est un littéral de la migration', () => {
    for (const [nom, mots] of Object.entries(REFUS_DE_LA_BASE)) expect(texte, nom).toContain(`'${mots.replace(/'/g, "''")}'`)
  })

  it('la fonction les lève dans l’ordre du module : l’accès, le logiciel, l’année, la période, les nombres, les empreintes', () => {
    const corps = corpsDe('noter_export_vers_un_logiciel')
    const ordre = ['acces', 'logiciel', 'annee', 'periode', 'nombres', 'empreintes'] as const
    const rangs = ordre.map((nom) => corps.indexOf(`'${REFUS_DE_LA_BASE[nom]}'`))
    expect(rangs.every((r) => r > 0)).toBe(true)
    expect([...rangs].sort((a, b) => a - b)).toEqual(rangs)
    // L'accès avant toute lecture : le premier refus précède la première mention d'une table.
    expect(corps.indexOf(`'${REFUS_DE_LA_BASE.acces}'`)).toBeLessThan(corps.indexOf('public.dossiers'))
  })

  it('les codes : 42501 pour l’accès et l’écriture par un autre chemin, 22023 pour une valeur, 23514 pour une ligne réécrite ou retirée', () => {
    const corps = corpsDe('noter_export_vers_un_logiciel')
    const garde = corpsDe('garder_exports_vers_un_logiciel')
    expect(code(REFUS_DE_LA_BASE.acces, corps)).toBe('42501')
    for (const nom of ['logiciel', 'annee', 'periode', 'nombres', 'empreintes'] as const) expect(code(REFUS_DE_LA_BASE[nom], corps), nom).toBe('22023')
    expect(code(REFUS_DE_LA_BASE.garde, garde)).toBe('42501')
    expect(code(REFUS_DE_LA_BASE.reecrit, garde)).toBe('23514')
    expect(code(REFUS_DE_LA_BASE.part, garde)).toBe('23514')
  })
})

describe('la liste fermée, les bornes et les colonnes sont celles de la base', () => {
  it('les logiciels : `logiciels_d_export()` des réglages gardés, une seule liste, celle des profils de l’application', () => {
    expect(texte).toContain('check (logiciel = any (public.logiciels_d_export()))')
    expect(corpsDe('noter_export_vers_un_logiciel')).toContain('not (p_logiciel = any (public.logiciels_d_export()))')
    expect(corpsDe('logiciels_d_export', lire(REGLAGES)).trim()).toBe(`select array[${LOGICIELS_DU_JOURNAL.map((l) => `'${l}'`).join(', ')}]::text[]`)
    expect(LOGICIELS_DU_JOURNAL).toBe(LOGICIELS_DES_REGLAGES)
    expect(LOGICIELS_DU_JOURNAL).toEqual(PROFILS_D_EXPORT.map((p) => p.id))
  })

  it('l’année, les nombres et la forme d’une empreinte : les bornes du module, dans les contraintes et dans la fonction', () => {
    const corps = corpsDe('noter_export_vers_un_logiciel')
    expect([ANNEE_MIN, ANNEE_MAX, ECRITURES_MAX, LIGNES_MAX]).toEqual([2000, 2100, 10_000_000, 100_000_000])
    expect(texte).toContain(`check (annee between ${ANNEE_MIN} and ${ANNEE_MAX})`)
    expect(corps).toContain(`p_annee < ${ANNEE_MIN} or p_annee > ${ANNEE_MAX}`)
    expect(texte).toContain(`check (nb_ecritures between 1 and ${ECRITURES_MAX} and nb_lignes between nb_ecritures and ${LIGNES_MAX})`)
    expect(corps).toContain(`p_nb_ecritures < 1 or p_nb_ecritures > ${ECRITURES_MAX}`)
    expect(corps).toContain(`p_nb_lignes < p_nb_ecritures or p_nb_lignes > ${LIGNES_MAX}`)
    expect(texte.split(`'${SHA256_HEX.source}'`)).toHaveLength(5)
    expect(texte).toContain('check (du <= au and du >= make_date(annee - 2, 1, 1) and au <= make_date(annee, 12, 31))')
    expect(corps).toContain('p_du < make_date(p_annee - 2, 1, 1) or p_au > make_date(p_annee, 12, 31)')
  })

  it('les colonnes que l’écran lit sont celles de la table, dans leur ordre ; les colonnes écartées de l’empreinte, celles que la base dit', () => {
    const corps = /create\s+table\s+public\.exports_vers_un_logiciel\s*\(([\s\S]*?)\n\);/i.exec(texte)![1]
    const colonnes = [...corps.matchAll(/^ {2}([a-z_]+) (?:uuid|text|integer|date|boolean|timestamptz)\b/gm)].map((m) => m[1])
    expect(COLONNES_DU_JOURNAL_DES_EXPORTS.split(', ')).toEqual(colonnes)
    const commentaire = /comment on column public\.exports_vers_un_logiciel\.empreinte_des_lignes is\s+'([^']*(?:''[^']*)*)'/.exec(texte)![1]
    expect(commentaire).toContain(`hors ${COLONNES_HORS_DE_L_EMPREINTE.slice(0, -1).join(', ')} et ${COLONNES_HORS_DE_L_EMPREINTE.at(-1)}`)
  })
})

describe('le retour', () => {
  it('exige les deux corps de la migration, à l’empreinte, se refuse sur un journal qui porte une ligne, et retire la table et ses deux fonctions', () => {
    for (const nom of ['noter_export_vers_un_logiciel', 'garder_exports_vers_un_logiciel']) {
      const empreinte = createHash('md5').update(corpsDe(nom)).digest('hex')
      expect(retour, nom).toMatch(new RegExp(`'public\\.${nom}\\([^)]*\\)'\\)\\)\\s+is distinct from '${empreinte}'`))
    }
    expect(retour).toContain('select count(*) into v_lignes from public.exports_vers_un_logiciel;')
    expect(retour).toMatch(/if v_lignes > 0 then\s+raise exception/)
    expect(retour).toMatch(/drop\s+function\s+public\.noter_export_vers_un_logiciel\(uuid,\s*text,\s*integer,\s*date,\s*date,\s*boolean,\s*integer,\s*integer,\s*text,\s*text\);/i)
    expect(retour).toMatch(/drop\s+table\s+public\.exports_vers_un_logiciel;/i)
    expect(retour).toMatch(/drop\s+function\s+public\.garder_exports_vers_un_logiciel\(\);/i)
    expect(retour).not.toContain('\\')
    expect(retour).not.toContain('\r')
  })
})

// Un FEC à dix-huit colonnes : un à-nouveau, une écriture de janvier, une de février.
const ENTETE = ['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib', 'CompAuxNum', 'CompAuxLib',
  'PieceRef', 'PieceDate', 'EcritureLib', 'Debit', 'Credit', 'EcritureLet', 'DateLet', 'ValidDate', 'Montantdevise', 'Idevise'].join('\t')
type Champs = Partial<Record<'journal' | 'num' | 'date' | 'compte' | 'libelle' | 'debit' | 'credit' | 'lettre' | 'dateLet' | 'valid', string>>
const ligne = (c: Champs = {}) => [
  c.journal ?? 'AC', c.journal === 'AN' ? 'À-nouveaux' : 'Achats', c.num ?? 'AC00001', c.date ?? '20260105', c.compte ?? '606100',
  'Compte', '', '', 'REF1', c.date ?? '20260105', c.libelle ?? 'Fournitures', c.debit ?? '100,00', c.credit ?? '0,00', c.lettre ?? '',
  c.dateLet ?? '', c.valid ?? '20260105', '', '',
].join('\t')
const fecDe = (...lignes: string[]) => [ENTETE, ...lignes].join('\r\n')
const AN = ligne({ journal: 'AN', num: 'AN00001', date: '20260101', compte: '512000', libelle: 'Report', debit: '50,00' })
const J1 = ligne()
const J2 = ligne({ compte: '512000', debit: '0,00', credit: '100,00' })
const F1 = ligne({ num: 'AC00002', date: '20260210', compte: '626000', libelle: 'Téléphone', debit: '20,00' })
const F2 = ligne({ num: 'AC00002', date: '20260210', compte: '512000', libelle: 'Téléphone', debit: '0,00', credit: '20,00' })
const FEC = fecDe(AN, J1, J2, F1, F2)
const JANVIER = { du: '2026-01-01', au: '2026-01-31', sansANouveaux: false }

describe('l’empreinte des lignes d’une période (EXPPER-Q3, la recommandation (A))', () => {
  it('les lignes datées de la période, d’un journal qui part, sans les quatre colonnes écartées, triées', () => {
    const lignes = lignesDeLEmpreinte(FEC, JANVIER)!
    expect(lignes).toHaveLength(3)
    expect(lignes.every((l) => l.split('\t').length === 18 - COLONNES_HORS_DE_L_EMPREINTE.length)).toBe(true)
    expect([...lignes].sort()).toEqual(lignes)
    expect(lignes.join('\n')).not.toMatch(/AC00001|AN00001/)
    expect(lignesDeLEmpreinte(FEC, { ...JANVIER, sansANouveaux: true })).toHaveLength(2)
    expect(lignesDeLEmpreinte(FEC, { du: '2026-02-01', au: '2026-02-28', sansANouveaux: false })).toHaveLength(2)
    expect(lignesDeLEmpreinte(FEC, { du: '2026-03-01', au: '2026-03-31', sansANouveaux: false })).toEqual([])
  })

  it('ne change pas quand seuls changent le numéro, la validation, le lettrage, l’ordre du fichier, une ligne hors de la période', async () => {
    const reference = await empreinteDesLignes(FEC, JANVIER)
    expect(reference).toMatch(SHA256_HEX)
    const memes = [
      fecDe(AN, ligne({ num: 'AC00007' }), ligne({ num: 'AC00007', compte: '512000', debit: '0,00', credit: '100,00' }), F1, F2),
      fecDe(AN, ligne({ valid: '20270415' }), J2, F1, F2),
      fecDe(AN, ligne({ lettre: 'AA', dateLet: '20260320' }), J2, F1, F2),
      fecDe(F2, J2, F1, AN, J1),
      fecDe(AN, J1, J2, ligne({ num: 'AC00002', date: '20260210', compte: '626000', libelle: 'Autre', debit: '25,00' }), F2),
      `${FEC}\r\n`,
    ]
    for (const autre of memes) expect(await empreinteDesLignes(autre, JANVIER)).toBe(reference)
  })

  it('change quand une ligne de la période change, apparaît ou disparaît ; les à-nouveaux comptent quand ils partent', async () => {
    const reference = await empreinteDesLignes(FEC, JANVIER)
    const autres = [
      fecDe(AN, ligne({ libelle: 'Fournitures de bureau' }), J2, F1, F2),
      fecDe(AN, ligne({ debit: '100,01' }), J2, F1, F2),
      fecDe(AN, ligne({ date: '20260106' }), J2, F1, F2),
      fecDe(AN, J1, J2, ligne({ num: 'AC00003', date: '20260131', compte: '625100' }), F1, F2),
      fecDe(AN, J1, F1, F2),
      fecDe(ligne({ journal: 'AN', num: 'AN00001', date: '20260101', compte: '512000', libelle: 'Report', debit: '60,00' }), J1, J2, F1, F2),
    ]
    for (const autre of autres) expect(await empreinteDesLignes(autre, JANVIER)).not.toBe(reference)
    const sans = await empreinteDesLignes(FEC, { ...JANVIER, sansANouveaux: true })
    expect(sans).not.toBe(reference)
    expect(await empreinteDesLignes(fecDe(J1, J2, F1, F2), { ...JANVIER, sansANouveaux: true })).toBe(sans)
  })

  it('un FEC qui ne se relit pas n’a pas d’empreinte : une colonne attendue absente, une ligne qui n’a pas le compte de champs', async () => {
    expect(lignesDeLEmpreinte(FEC.replace('EcritureLet', 'Lettrage'), JANVIER)).toBeNull()
    expect(lignesDeLEmpreinte(FEC.replace('\tJournalCode', '\tJournal').replace(/^JournalCode/, 'Journal'), JANVIER)).toBeNull()
    expect(lignesDeLEmpreinte(fecDe(AN, J1.split('\t').slice(1).join('\t')), JANVIER)).toBeNull()
    expect(lignesDeLEmpreinte('', JANVIER)).toBeNull()
    expect(await empreinteDesLignes('', JANVIER)).toBeNull()
  })

  it('le SHA-256 en hexadécimal minuscule (le vecteur du texte vide, FIPS 180-2)', async () => {
    expect(await sha256Hex(new Uint8Array())).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('les lignes de l’empreinte sont celles qui partent dans le fichier de la période (le FEC fictif d’une année)', () => {
  let fictif: FecFictif
  beforeAll(() => { fictif = composerLeFecFictif({ sansReglement: 'vides' }) })

  it('pour chaque mois, avec et sans les à-nouveaux, aux dix-huit et aux vingt-deux colonnes : autant de lignes que le fichier', () => {
    const bornes = { debut: `${ANNEE_DU_FEC_FICTIF}-01-01`, fin: `${ANNEE_DU_FEC_FICTIF}-12-31` }
    let comparees = 0
    for (const fec of [fictif.dixHuit, fictif.vingtDeux]) {
      for (const sansANouveaux of [false, true]) {
        const exercice = mettreEnFormePourAcd(fec, { ...REGLAGES_PROPOSES_ACD, sansANouveaux })
        if (!exercice.ok) throw new Error(exercice.refus.join(' '))
        expect(lignesDeLEmpreinte(fec, { du: bornes.debut, au: bornes.fin, sansANouveaux })).toHaveLength(exercice.lignes)
        for (const { du, au } of moisDeLExercice(bornes)) {
          const tranche = restreindreALaPeriode(fec, exercice, sansANouveaux, { du, au })
          const lignes = lignesDeLEmpreinte(fec, { du, au, sansANouveaux })
          expect(lignes, `${du} ${sansANouveaux}`).not.toBeNull()
          if (!tranche.ok) continue
          expect(lignes, `${du} ${sansANouveaux}`).toHaveLength(tranche.lignes)
          comparees++
        }
      }
    }
    // Un plancher : sinon des tranches toutes refusées passeraient pour égales.
    expect(comparees).toBeGreaterThanOrEqual(20)
  })
})

const NOTE: NoteDUnExport = {
  logiciel: 'acd', annee: 2026, du: '2026-01-01', au: '2026-12-31', sansANouveaux: false, nbEcritures: 2, nbLignes: 4,
  empreinteDuFichier: 'a'.repeat(64), empreinteDesLignes: 'b'.repeat(64),
}

describe('la note d’un export, et ses refus avant l’appel sous les mots de la base', () => {
  it('une note que l’application compose passe ; chaque valeur hors de la règle de la base se refuse sous son refus', () => {
    expect(refusDeLaNote(NOTE)).toBeNull()
    expect(refusDeLaNote({ ...NOTE, du: '2024-01-01', au: '2026-12-31' })).toBeNull()
    expect(refusDeLaNote({ ...NOTE, nbEcritures: 1, nbLignes: 1 })).toBeNull()
    const cas: [Partial<NoteDUnExport>, keyof typeof REFUS_DE_LA_BASE][] = [
      [{ logiciel: 'quadra' }, 'logiciel'],
      [{ logiciel: 'ACD' }, 'logiciel'],
      [{ annee: 1999 }, 'annee'],
      [{ annee: 2101 }, 'annee'],
      [{ annee: 2026.5 }, 'annee'],
      [{ du: '2026-02-01', au: '2026-01-31' }, 'periode'],
      [{ du: '2023-12-31' }, 'periode'],
      [{ au: '2027-01-01' }, 'periode'],
      [{ du: '2026-02-30' }, 'periode'],
      [{ du: '' }, 'periode'],
      [{ nbEcritures: 0, nbLignes: 0 }, 'nombres'],
      [{ nbEcritures: 3, nbLignes: 2 }, 'nombres'],
      [{ nbEcritures: ECRITURES_MAX + 1, nbLignes: ECRITURES_MAX + 1 }, 'nombres'],
      [{ nbLignes: LIGNES_MAX + 1 }, 'nombres'],
      [{ nbLignes: 4.5 }, 'nombres'],
      [{ empreinteDuFichier: 'A'.repeat(64) }, 'empreintes'],
      [{ empreinteDesLignes: 'b'.repeat(63) }, 'empreintes'],
    ]
    for (const [changement, refus] of cas) expect(refusDeLaNote({ ...NOTE, ...changement }), JSON.stringify(changement)).toBe(REFUS_DE_LA_BASE[refus])
    // Dans l'ordre de la fonction : le logiciel avant l'année, l'année avant la période, la période avant les nombres.
    expect(refusDeLaNote({ ...NOTE, logiciel: 'x', annee: 1 })).toBe(REFUS_DE_LA_BASE.logiciel)
    expect(refusDeLaNote({ ...NOTE, annee: 1, du: 'x' })).toBe(REFUS_DE_LA_BASE.annee)
    expect(refusDeLaNote({ ...NOTE, du: 'x', nbEcritures: 0 })).toBe(REFUS_DE_LA_BASE.periode)
    expect(refusDeLaNote({ ...NOTE, nbEcritures: 0, empreinteDuFichier: '' })).toBe(REFUS_DE_LA_BASE.nombres)
  })

  it('composée après le téléchargement : l’année de la clôture, la période, les nombres, l’empreinte des octets et celle des lignes', async () => {
    const octets = new TextEncoder().encode('le fichier parti')
    const issue = await noteDeLExport({
      logiciel: 'acd', exercice: { debut: '2026-01-01', fin: '2026-12-31' }, periode: JANVIER, ecritures: 1, lignes: 3, octets,
      fecReglementaire: FEC,
    })
    expect(issue).toEqual({
      ok: true,
      note: {
        logiciel: 'acd', annee: 2026, du: '2026-01-01', au: '2026-01-31', sansANouveaux: false, nbEcritures: 1, nbLignes: 3,
        empreinteDuFichier: createHash('sha256').update(octets).digest('hex'), empreinteDesLignes: await empreinteDesLignes(FEC, JANVIER),
      },
    })
    expect(await noteDeLExport({
      logiciel: 'acd', exercice: { debut: '2026-01-01', fin: '2026-12-31' }, periode: JANVIER, ecritures: 1, lignes: 3, octets,
      fecReglementaire: FEC.replace('ValidDate', 'Validation'),
    })).toEqual({ ok: false, motif: 'le FEC de l’exercice ne se relit pas : l’empreinte de ses lignes ne se calcule pas' })
    expect(await noteDeLExport({
      logiciel: 'tra', exercice: { debut: '2026-01-01', fin: '2026-12-31' }, periode: JANVIER, ecritures: 1, lignes: 3, octets,
      fecReglementaire: FEC,
    })).toEqual({ ok: false, motif: REFUS_DE_LA_BASE.logiciel })
  })
})

const exportNote = (n: Partial<ExportVersUnLogiciel> = {}): ExportVersUnLogiciel => ({
  id: 'x1', dossier_id: 'd1', logiciel: 'acd', annee: 2026, du: '2026-01-01', au: '2026-01-31', sans_a_nouveaux: false,
  nb_ecritures: 1, nb_lignes: 2, empreinte_du_fichier: 'a'.repeat(64), empreinte_des_lignes: 'b'.repeat(64),
  exporte_par: 'u-autre', exporte_le: '2026-02-03T10:00:00Z', ...n,
})

describe('ce que l’écran dit du journal', () => {
  it('une ligne rendue n’est lisible que sous la forme que la base lui donne', () => {
    expect(exportNoteLisible(exportNote())).toBe(true)
    for (const n of [
      { du: '2026-02-01' }, { au: '2026-1-31' }, { annee: 2026.5 }, { nb_lignes: '2' as unknown as number },
      { empreinte_du_fichier: 'A'.repeat(64) }, { empreinte_des_lignes: null as unknown as string }, { exporte_le: 'hier' },
      { sans_a_nouveaux: 'non' as unknown as boolean }, { exporte_par: null as unknown as string },
    ] as Partial<ExportVersUnLogiciel>[]) expect(exportNoteLisible(exportNote(n)), JSON.stringify(n)).toBe(false)
  })

  it('les exports qui recoupent la période d’un jour au moins, du plus récent au plus ancien', () => {
    const janvier = exportNote({ id: 'a' })
    const fevrier = exportNote({ id: 'b', du: '2026-02-01', au: '2026-02-28', exporte_le: '2026-03-02T09:00:00Z' })
    const annee = exportNote({ id: 'c', au: '2026-12-31', exporte_le: '2026-12-01T10:00:00Z' })
    const memeInstant = exportNote({ id: 'd', au: '2026-12-31', exporte_le: '2026-12-01T10:00:00Z' })
    const tous = [janvier, fevrier, annee, memeInstant]
    expect(exportsQuiRecoupent(tous, { du: '2026-01-31', au: '2026-01-31' }).map((e) => e.id)).toEqual(['d', 'c', 'a'])
    expect(exportsQuiRecoupent(tous, { du: '2026-02-01', au: '2026-02-01' }).map((e) => e.id)).toEqual(['d', 'c', 'b'])
    expect(exportsQuiRecoupent([janvier, fevrier], { du: '2026-03-01', au: '2026-12-31' })).toEqual([])
  })

  it('qui a exporté : « vous » (sans la casse), l’adresse que la session lit, sinon « le cabinet »', () => {
    const equipe = new Map([['u-autre', 'compta@cabinet.test']])
    expect(quiAExporte('U-MOI', 'u-moi', equipe)).toBe('vous')
    expect(quiAExporte('u-autre', 'u-moi', equipe)).toBe('compta@cabinet.test')
    expect(quiAExporte('u-parti', 'u-moi', equipe)).toBe('le cabinet')
    expect(quiAExporte('u-autre', null, new Map())).toBe('le cabinet')
  })

  it('« déjà exportée le … par … » : la même période, ou les bornes de celle qui la recoupe ; ses nombres ; les à-nouveaux écartés', () => {
    const e = exportNote({ nb_lignes: 1 })
    expect(phraseDejaExportee(e, { du: '2026-01-01', au: '2026-01-31' }, null, new Map()))
      .toBe('Déjà exportée le 03/02/2026 par le cabinet : cette période même (1 écriture, 1 ligne).')
    expect(phraseDejaExportee(exportNote({ nb_ecritures: 3, nb_lignes: 7, sans_a_nouveaux: true }), { du: '2026-01-01', au: '2026-12-31' }, null, new Map()))
      .toBe('Déjà exportée le 03/02/2026 par le cabinet : la période du 01/01/2026 au 31/01/2026, qui recoupe celle-ci (3 écritures, 7 lignes, sans les à-nouveaux).')
  })

  it('ce que les lignes d’aujourd’hui disent d’un export noté : en calcul, illisibles, inchangées, changées', () => {
    const e = exportNote()
    expect(phraseDuChangement(e, null)).toBe('Les écritures d’aujourd’hui se comparent à cet export…')
    expect(phraseDuChangement(e, new Map())).toBe('Les écritures d’aujourd’hui se comparent à cet export…')
    expect(phraseDuChangement(e, new Map([['x1', null]]))).toBe('Ce qui a changé depuis ne se dit pas : le FEC d’aujourd’hui ne se relit pas.')
    expect(phraseDuChangement(e, new Map([['x1', 'b'.repeat(64)]]))).toBe('Aucune écriture de cette période n’a changé depuis.')
    expect(phraseDuChangement(e, new Map([['x1', 'c'.repeat(64)]])))
      .toBe('Une écriture de cette période a changé depuis : le logiciel ne la porte pas telle qu’elle est aujourd’hui.')
  })

  it('les attentions : un journal illisible le dit sans rien dire des périodes ; le vide d’un journal lu ; un export par attention', () => {
    const illisible: LectureDuJournal = { etat: 'illisible', dossierId: 'd1', logiciel: 'acd', motif: 'Accès refusé à ce dossier.' }
    expect(attentionsDuJournal(illisible, { du: '2026-01-01', au: '2026-12-31' }, null, null)).toEqual([{
      cle: 'illisible', attention: true,
      texte: 'Le journal des exports n’a pas pu se lire (Accès refusé à ce dossier) : rien n’est dit des périodes déjà exportées.',
    }])
    const lu = (exports: ExportVersUnLogiciel[]): LectureDuJournal => ({ etat: 'lu', dossierId: 'd1', logiciel: 'acd', exports, equipe: new Map() })
    expect(attentionsDuJournal(lu([exportNote()]), { du: '2026-02-01', au: '2026-02-28' }, null, null)).toEqual([
      { cle: 'aucun', attention: false, texte: 'Aucun export de cette période n’est noté dans le journal du dossier.' },
    ])
    expect(attentionsDuJournal(lu([exportNote()]), { du: '2026-01-01', au: '2026-12-31' }, new Map([['x1', 'b'.repeat(64)]]), 'u-autre')).toEqual([{
      cle: 'x1', attention: true,
      texte: 'Déjà exportée le 03/02/2026 par vous : la période du 01/01/2026 au 31/01/2026, qui recoupe celle-ci (1 écriture, 2 lignes). '
        + 'Aucune écriture de cette période n’a changé depuis.',
    }])
  })

  it('la note dite au bilan de l’export : notée, ou partie sans être notée, le motif sans son point final', () => {
    expect(EXPORT_NOTE).toBe('L’export est noté dans le journal du dossier.')
    expect(phraseDeLExportNonNote(REFUS_DE_LA_BASE.acces))
      .toBe('Le fichier est parti, mais l’export n’a pas pu se noter (Accès refusé à ce dossier) : le journal ne le dira pas au prochain export.')
  })
})
