import { beforeAll, describe, expect, it } from 'vitest'
import { ANNEE_DU_FEC_FICTIF, composerLeFecFictif, type FecFictif } from '../test/fecFictif'
import {
  centimesDuFec, dateCivileValide, EXERCICE_ENTIER, exerciceCivil, EXPORT_PAR_PERIODE_OFFERT, jugerLaPeriode, moisDeLExercice,
  moisNonCouverts, nomDuFichierDeLaPeriode, phraseDesMoisNonCouverts, phraseDesNumeros, restreindreALaPeriode,
  trimestresDeLExercice, type ExportDeLaPeriode,
} from './exportParPeriode'
import { mettreEnFormePourAcd, REGLAGES_PROPOSES_ACD, type ExportMisEnForme, type ReglagesDuProfil } from './profilsDExport'

// L'EXPORT PAR PÉRIODE (EXP-Q3 (A)). Ce que ces cas gardent : la période jugée contre l'exercice (jamais deux exercices, le
// calendrier civil) ; le fichier d'une période, TRANCHE du fichier de l'exercice — chaque ligne à l'octet, le numéro continu
// d'ACD celui de l'exercice, douze mois qui refont l'exercice ; l'exercice entier rendu à l'identique ; l'équilibre au centime ;
// une écriture coupée refusée ; les mois non couverts dits.

const decoder = new TextDecoder('windows-1252')
const lignesDe = (texte: string) => texte.replace(/\r\n$/, '').split('\r\n')
const reglages = (o: Partial<ReglagesDuProfil> = {}): ReglagesDuProfil => ({ ...REGLAGES_PROPOSES_ACD, ...o })
const EXERCICE = exerciceCivil(2026)
// L'année du FEC fictif (2025, outils/fec/) : celle de ses douze mois.
const FICTIF = exerciceCivil(ANNEE_DU_FEC_FICTIF)
const JANVIER_FICTIF = { du: FICTIF.debut, au: `${ANNEE_DU_FEC_FICTIF}-01-31` }

function exercice(fec: string, r: ReglagesDuProfil = reglages()): Extract<ExportMisEnForme, { ok: true }> {
  const m = mettreEnFormePourAcd(fec, r)
  if (!m.ok) throw new Error(m.refus.join(' '))
  return m
}
function reussi(p: ExportDeLaPeriode): Extract<ExportDeLaPeriode, { ok: true }> {
  if (!p.ok) throw new Error(p.refus.join(' '))
  return p
}

describe('le drapeau', () => {
  it('est levé : sans migration, l’exercice entier part comme hier et une période en est une tranche', () => {
    expect(EXPORT_PAR_PERIODE_OFFERT).toBe(true)
  })
})

describe('la période jugée contre l’exercice', () => {
  it('l’exercice entier, d’emblée', () => {
    expect(jugerLaPeriode(EXERCICE_ENTIER, EXERCICE)).toEqual({ ok: true, du: '2026-01-01', au: '2026-12-31', entiere: true, libelle: 'l’exercice entier' })
  })

  it('douze mois et quatre trimestres civils, février compris (année bissextile ou non)', () => {
    const mois = moisDeLExercice(EXERCICE)
    expect(mois).toHaveLength(12)
    expect(mois[1]).toEqual({ mois: '2026-02', du: '2026-02-01', au: '2026-02-28', libelle: 'février 2026' })
    expect(moisDeLExercice(exerciceCivil(2028))[1].au).toBe('2028-02-29')
    expect(trimestresDeLExercice(EXERCICE).map((t) => [t.du, t.au])).toEqual([
      ['2026-01-01', '2026-03-31'], ['2026-04-01', '2026-06-30'], ['2026-07-01', '2026-09-30'], ['2026-10-01', '2026-12-31']])
    expect(trimestresDeLExercice(EXERCICE)[0].libelle).toBe('1er trimestre (janvier à mars 2026)')
    expect(jugerLaPeriode({ sorte: 'mois', mois: '2026-03' }, EXERCICE)).toMatchObject({ ok: true, du: '2026-03-01', au: '2026-03-31', entiere: false })
    expect(jugerLaPeriode({ sorte: 'trimestre', rang: 4 }, EXERCICE)).toMatchObject({ ok: true, du: '2026-10-01', au: '2026-12-31' })
  })

  it('un premier exercice commencé en cours de mois : le premier mois réduit à ses jours dans l’exercice', () => {
    const premier = { debut: '2026-03-15', fin: '2026-12-31' }
    expect(moisDeLExercice(premier)[0]).toMatchObject({ du: '2026-03-15', au: '2026-03-31' })
    expect(trimestresDeLExercice(premier).map((t) => [t.du, t.au])).toEqual([
      ['2026-03-15', '2026-05-31'], ['2026-06-01', '2026-08-31'], ['2026-09-01', '2026-11-30'], ['2026-12-01', '2026-12-31']])
  })

  it('des bornes hors de l’exercice, inversées, à saisir ou qui ne sont pas des dates se refusent', () => {
    expect(jugerLaPeriode({ sorte: 'bornes', du: '2025-12-15', au: '2026-01-31' }, EXERCICE)).toMatchObject({ ok: false, refus: expect.stringMatching(/jamais deux exercices/) })
    expect(jugerLaPeriode({ sorte: 'bornes', du: '2026-12-01', au: '2027-01-15' }, EXERCICE)).toMatchObject({ ok: false })
    expect(jugerLaPeriode({ sorte: 'bornes', du: '2026-05-01', au: '2026-04-30' }, EXERCICE)).toMatchObject({ ok: false, refus: expect.stringMatching(/vient après/) })
    expect(jugerLaPeriode({ sorte: 'bornes', du: '2026-02-30', au: '2026-03-31' }, EXERCICE)).toMatchObject({ ok: false, refus: expect.stringMatching(/calendrier/) })
    expect(jugerLaPeriode({ sorte: 'bornes', du: '', au: '2026-03-31' }, EXERCICE)).toMatchObject({ ok: false, refus: expect.stringMatching(/à saisir/) })
    expect(jugerLaPeriode({ sorte: 'mois', mois: '2027-01' }, EXERCICE)).toMatchObject({ ok: false })
    expect(jugerLaPeriode({ sorte: 'trimestre', rang: 5 }, EXERCICE)).toMatchObject({ ok: false })
  })

  it('des bornes qui couvrent l’exercice entier SONT l’exercice entier : le nom d’hier', () => {
    const p = jugerLaPeriode({ sorte: 'bornes', du: '2026-01-01', au: '2026-12-31' }, EXERCICE)
    expect(p).toMatchObject({ ok: true, entiere: true })
    if (p.ok) expect(nomDuFichierDeLaPeriode('123456789FEC20261231.txt', p)).toBe('123456789FEC20261231.txt')
  })

  it('les dates civiles, sans objet Date', () => {
    for (const d of ['2026-01-01', '2028-02-29', '2026-12-31']) expect(dateCivileValide(d)).toBe(true)
    for (const d of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '26-01-01', '2026-01-00', '']) expect(dateCivileValide(d)).toBe(false)
  })

  it('le nom du fichier porte la période, la date de clôture de l’exercice gardée', () => {
    const p = jugerLaPeriode({ sorte: 'mois', mois: '2026-01' }, EXERCICE)
    if (!p.ok) throw new Error(p.refus)
    expect(nomDuFichierDeLaPeriode('123456789FEC20261231.txt', p)).toBe('123456789FEC20261231_20260101-20260131.txt')
  })

  it('un montant du FEC en centimes entiers', () => {
    expect(centimesDuFec('1234,56')).toBe(123456)
    expect(centimesDuFec('0,5')).toBe(50)
    expect(centimesDuFec('12')).toBe(1200)
    expect(centimesDuFec('-3,10')).toBe(-310)
    for (const m of ['1 234,56', '1234.56', '', '1,234']) expect(centimesDuFec(m)).toBeNull()
  })
})

describe('le fichier d’une période, tranche du fichier de l’exercice (le FEC fictif)', () => {
  let fictif: FecFictif
  beforeAll(() => { fictif = composerLeFecFictif({ sansReglement: 'vides' }) })

  it('l’exercice entier : le fichier de l’exercice, à l’octet, et ses comptes, journaux et numéros', () => {
    for (const fec of [fictif.vingtDeux, fictif.dixHuit]) {
      for (const sansANouveaux of [false, true]) {
        const ex = exercice(fec, reglages({ sansANouveaux }))
        const p = reussi(restreindreALaPeriode(fec, ex, sansANouveaux, { du: FICTIF.debut, au: FICTIF.fin }))
        expect(p.texte).toBe(ex.texte)
        expect(p.octets).toBe(ex.octets)
        expect(p.ecritures).toBe(ex.ecritures)
        expect(p.lignes).toBe(ex.lignes)
        expect([...p.numeros]).toEqual([...ex.numeros])
        expect(p.comptes).toEqual(ex.comptes)
        expect(p.journaux).toEqual(ex.journaux)
        expect(p.debit).toBe(p.credit)
      }
    }
  })

  it('douze mois refont l’exercice : chaque ligne à l’octet, chaque numéro une fois, sous le même en-tête', () => {
    const ex = exercice(fictif.vingtDeux)
    const lignesDeLExercice = lignesDe(ex.texte)
    const vues: string[] = []
    const numeros = new Map<string, number>()
    let mensuels = 0
    for (const m of moisDeLExercice(FICTIF)) {
      const p = restreindreALaPeriode(fictif.vingtDeux, ex, false, m)
      if (!p.ok) { expect(p.refus).toEqual(['Aucune écriture dans cette période : rien à exporter.']); continue }
      mensuels++
      const lignes = lignesDe(p.texte)
      expect(lignes[0]).toBe(lignesDeLExercice[0])
      // Encodé comme l'exercice : les octets se relisent en Windows-1252.
      expect(decoder.decode(p.octets)).toBe(p.texte)
      for (const l of lignes.slice(1)) {
        const date = l.split('\t')[3]
        expect(date >= m.du.replaceAll('-', '') && date <= m.au.replaceAll('-', '')).toBe(true)
      }
      vues.push(...lignes.slice(1))
      for (const [k, v] of p.numeros) { expect(numeros.has(k)).toBe(false); numeros.set(k, v) }
      expect(p.debit).toBe(p.credit)
    }
    expect(mensuels).toBeGreaterThan(1)
    // Chaque ligne de l'exercice dans un et un seul mois, telle quelle.
    expect([...vues].sort()).toEqual(lignesDeLExercice.slice(1).sort())
    expect([...numeros].sort()).toEqual([...ex.numeros].sort())
  })

  it('le numéro continu d’ACD reste celui de l’exercice : un mois ne repart pas de 1', () => {
    const ex = exercice(fictif.vingtDeux)
    const mois = moisDeLExercice(FICTIF).map((m) => restreindreALaPeriode(fictif.vingtDeux, ex, false, m)).filter((p) => p.ok)
    const tardif = mois.at(-1)!
    if (!tardif.ok) throw new Error('inatteignable')
    expect(tardif.premierNumero).toBeGreaterThan(1)
    for (const l of lignesDe(tardif.texte).slice(1)) {
      const num = Number(l.split('\t')[2])
      expect(num).toBeGreaterThanOrEqual(tardif.premierNumero)
      expect(num).toBeLessThanOrEqual(tardif.dernierNumero)
    }
    expect(phraseDesNumeros(tardif, false)).toMatch(/décalera ces numéros/)
    expect(phraseDesNumeros(tardif, true)).not.toMatch(/décalera/)
  })

  it('les à-nouveaux : dans la période qui porte le premier jour, absents quand on les écarte', () => {
    const fec = fictif.vingtDeux
    const avec = reussi(restreindreALaPeriode(fec, exercice(fec), false, JANVIER_FICTIF))
    const sans = reussi(restreindreALaPeriode(fec, exercice(fec, reglages({ sansANouveaux: true })), true, JANVIER_FICTIF))
    expect(avec.journaux.some((j) => j.nous === 'AN')).toBe(fictif.aNouveaux > 0)
    expect(sans.journaux.some((j) => j.nous === 'AN')).toBe(false)
  })

  // EXPPER-Q4 (A) : la numérotation compte toujours l'exercice à-nouveaux compris. Hier, janvier exporté avec eux et février sans
  // eux partageaient un numéro (la suite sans à-nouveaux repartait d'un cran plus bas).
  it('janvier avec les à-nouveaux et février sans eux ne portent jamais le même numéro (EXPPER-Q4)', () => {
    const fec = fictif.vingtDeux
    expect(fictif.aNouveaux).toBeGreaterThan(0)
    const [janvier, fevrier] = moisDeLExercice(FICTIF)
    const janvierAvec = reussi(restreindreALaPeriode(fec, exercice(fec), false, janvier))
    const exSans = exercice(fec, reglages({ sansANouveaux: true }))
    const fevrierSans = reussi(restreindreALaPeriode(fec, exSans, true, fevrier))
    const fevrierAvec = reussi(restreindreALaPeriode(fec, exercice(fec), false, fevrier))
    const nums = (p: { texte: string }) => lignesDe(p.texte).slice(1).map((l) => l.split('\t')[2])
    const deJanvier = new Set(nums(janvierAvec))
    expect(nums(fevrierSans).filter((n) => deJanvier.has(n))).toEqual([])
    // Février a les mêmes numéros, qu'on écarte les à-nouveaux ou non.
    expect(nums(fevrierSans)).toEqual(nums(fevrierAvec))
    expect(fevrierSans.premierNumero).toBe(fevrierAvec.premierNumero)
    expect(fevrierSans.premierNumero).toBe(janvierAvec.dernierNumero + 1)
    expect(phraseDesNumeros(fevrierSans, true)).toMatch(/à-nouveaux compris/)
  })
})

describe('les refus d’une période', () => {
  const ENTETE = ['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib', 'CompAuxNum', 'CompAuxLib',
    'PieceRef', 'PieceDate', 'EcritureLib', 'Debit', 'Credit', 'EcritureLet', 'DateLet', 'ValidDate', 'Montantdevise', 'Idevise'].join('\t')
  const l = (num: string, date: string, compte: string, debit: string, credit: string) =>
    ['BQ', 'Banque', num, date, compte, 'Compte', '', '', 'REL-1', date, 'Relevé', debit, credit, '', '', date, '', ''].join('\t')
  const fec = (...lignes: string[]) => [ENTETE, ...lignes].join('\r\n')

  it('une écriture dont les lignes tombent de part et d’autre se refuse, nommée', () => {
    const f = fec(l('BQ00001', '20260131', '512000', '10,00', '0,00'), l('BQ00001', '20260201', '706000', '0,00', '10,00'))
    const p = restreindreALaPeriode(f, exercice(f), false, { du: '2026-01-01', au: '2026-01-31' })
    expect(p).toEqual({ ok: false, refus: [expect.stringMatching(/^L’écriture 1 a des lignes de part et d’autre/)] })
  })

  it('une période qui ne s’équilibre pas ne part pas', () => {
    const f = fec(l('BQ00001', '20260110', '512000', '10,00', '0,00'), l('BQ00001', '20260110', '706000', '0,00', '9,99'))
    const p = restreindreALaPeriode(f, exercice(f), false, { du: '2026-01-01', au: '2026-01-31' })
    expect(p).toMatchObject({ ok: false, refus: [expect.stringMatching(/ne s’équilibre pas/)] })
  })

  it('une période sans écriture, ou un FEC qui ne se relit pas contre le fichier, n’exporte rien', () => {
    const f = fec(l('BQ00001', '20260110', '512000', '10,00', '0,00'), l('BQ00001', '20260110', '706000', '0,00', '10,00'))
    expect(restreindreALaPeriode(f, exercice(f), false, { du: '2026-02-01', au: '2026-02-28' })).toMatchObject({ ok: false, refus: [expect.stringMatching(/Aucune écriture/)] })
    expect(restreindreALaPeriode(f + '\r\n' + l('BQ00002', '20260111', '512000', '1,00', '0,00'), exercice(f), false, { du: EXERCICE.debut, au: EXERCICE.fin }))
      .toMatchObject({ ok: false, refus: [expect.stringMatching(/ne se relit pas/)] })
  })

  it('le compte d’une période ne nomme que ses comptes et ses journaux', () => {
    const f = fec(l('BQ00001', '20260110', '512000', '10,00', '0,00'), l('BQ00001', '20260110', '706000', '0,00', '10,00'),
      l('BQ00002', '20260210', '512000', '5,00', '0,00'), l('BQ00002', '20260210', '758000', '0,00', '5,00'))
    const p = reussi(restreindreALaPeriode(f, exercice(f), false, { du: '2026-02-01', au: '2026-02-28' }))
    expect(p.comptes.map((c) => c.nous)).toEqual(['512000', '758000'])
    expect(p.ecritures).toBe(1)
    expect([...p.numeros]).toEqual([['BQ00002', 2]])
    expect(lignesDe(p.texte).slice(1).map((x) => x.split('\t')[2])).toEqual(['2', '2'])
    expect(p.debit).toBe(500)
  })
})

describe('les mois non couverts par un relevé contrôlé', () => {
  it('se disent, une attention, mois par mois', () => {
    const recus = new Set(['2026-01', '2026-03'])
    const mois = moisNonCouverts({ du: '2026-01-01', au: '2026-03-31' }, (m) => recus.has(m))
    expect(mois).toEqual(['2026-02'])
    expect(phraseDesMoisNonCouverts(mois)).toBe('Le mois de février 2026 n’est pas couvert jusqu’à sa fin par un relevé contrôlé : des écritures de banque peuvent y manquer encore.')
    expect(phraseDesMoisNonCouverts(['2026-02', '2026-03'])).toMatch(/^Les mois de février 2026 et mars 2026 ne sont pas couverts jusqu’à leur fin/)
  })
})

describe('Filet du 01/01/2027 — une journée, et les journaux réunis d’une période', () => {
  it('des bornes d’un seul jour (le 31 décembre) sont une période acceptée', () => {
    expect(jugerLaPeriode({ sorte: 'bornes', du: '2026-12-31', au: '2026-12-31' }, EXERCICE)).toEqual({
      ok: true, du: '2026-12-31', au: '2026-12-31', entiere: false, libelle: 'la période du 31/12/2026 au 31/12/2026',
    })
  })

  it('AC et BQ sous le même code HA : l’exercice les dit réunis, février (la Banque seule) ne dit aucune réunion', () => {
    const ENTETE = ['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib', 'CompAuxNum', 'CompAuxLib',
      'PieceRef', 'PieceDate', 'EcritureLib', 'Debit', 'Credit', 'EcritureLet', 'DateLet', 'ValidDate', 'Montantdevise', 'Idevise'].join('\t')
    const ligne = (journal: string, lib: string, num: string, date: string, compte: string, debit: string, credit: string) =>
      [journal, lib, num, date, compte, 'Compte', '', '', 'P-1', date, 'Libellé', debit, credit, '', '', date, '', ''].join('\t')
    const f = [
      ENTETE,
      ligne('AC', 'Achats', 'AC00001', '20260110', '606100', '10,00', '0,00'),
      ligne('AC', 'Achats', 'AC00001', '20260110', '401000', '0,00', '10,00'),
      ligne('BQ', 'Banque', 'BQ00001', '20260210', '512000', '5,00', '0,00'),
      ligne('BQ', 'Banque', 'BQ00001', '20260210', '758000', '0,00', '5,00'),
    ].join('\r\n') + '\r\n'
    const ex = exercice(f, reglages({ journaux: { ...REGLAGES_PROPOSES_ACD.journaux, AC: 'HA', BQ: 'HA' } }))
    expect(ex.reunis).toHaveLength(1)
    expect(ex.reunis[0].journaux.map((j) => j.nous)).toEqual(['AC', 'BQ'])
    const fevrier = reussi(restreindreALaPeriode(f, ex, false, { du: '2026-02-01', au: '2026-02-28' }))
    expect(fevrier.lignes).toBe(2)
    expect(fevrier.journaux.map((j) => j.nous)).toEqual(['BQ'])
    expect(fevrier.reunis).toEqual([])
  })
})
