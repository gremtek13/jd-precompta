import { describe, expect, it } from 'vitest'
import { AUCUNE_DECISION, interpreterReleve, operationsDuPdf, phraseDuControleSansLesDatesAVenir, type ReglageDeLImport } from './importReleve'
import { controlerSolde, phraseDesSoldesDuControle, phraseDuSoldeAuJourDeLImport, soldesAuJourDeLImport } from './soldeReleve'

// IMPORT-FUTUR-Q2 (A), tranchée par le cabinet le 27/12/2026 : un export du 20/12 qui imprime « SOLDE AU 31/12/2026 », égal au
// solde du jour, faisait garder un contrôle cohérent jusqu'au 31 — décembre entier tenu pour couvert. La fin du contrôle est
// ramenée au jour de l'import : le relevé couvre jusqu'à aujourd'hui, pas au-delà, et l'aperçu le dit avant le clic. Le jour
// est toujours donné, jamais lu à l'horloge de la machine. Données FICTIVES.

const signe = (o: Partial<ReglageDeLImport> = {}): ReglageDeLImport => ({
  colDate: 0, colLibelle: 1, hasHeader: true, format: 'signe', colMontant: 2, colDebit: 2, colCredit: 3, colSolde: null, ...o,
})
const LE_20 = '2026-12-20'
const EXPORT_DU_20 = [
  ['01/12/2026', 'SOLDE AU 30/11/2026', '500,00'],
  ['05/12/2026', 'CB PHARMACIE', '-12,50'],
  ['18/12/2026', 'VIR CPAM', '120,00'],
  ['31/12/2026', 'SOLDE AU 31/12/2026', '607,50'],
]
const PHRASE = 'Le solde de clôture du fichier est daté du 31/12/2026, après aujourd’hui (20/12/2026) : le contrôle s’arrête à '
  + 'aujourd’hui, et ce relevé ne couvre que jusqu’au 20/12/2026. Les jours qui suivent attendent le relevé suivant.'

describe('soldesAuJourDeLImport', () => {
  it('ramène au jour de l’import le seul solde de clôture daté après lui, son montant gardé, l’ouverture en tête', () => {
    const r = soldesAuJourDeLImport([{ date: '2026-12-31', montant: 607.5 }, { date: '2026-12-01', montant: 500 }], LE_20)
    expect(r).toEqual({
      soldes: [{ date: '2026-12-01', montant: 500 }, { date: LE_20, montant: 607.5 }],
      ramene: { imprime: '2026-12-31', jour: LE_20 }, sansControle: null,
    })
  })

  // diff-11#2 : une ouverture datée du jour même et une clôture à venir finissent à la même date une fois la clôture ramenée ;
  // dans l'ordre d'un fichier antichronologique, le tri stable de `controlerSolde` prenait la clôture pour l'ouverture.
  it('une ouverture datée du jour même, un fichier antichronologique : l’ouverture reste l’ouverture', () => {
    const r = soldesAuJourDeLImport([{ date: '2026-12-31', montant: 150 }, { date: LE_20, montant: 100 }], LE_20)
    expect(r.soldes).toEqual([{ date: LE_20, montant: 100 }, { date: LE_20, montant: 150 }])
    expect(controlerSolde(r.soldes, [{ montant: 50 }])).toMatchObject({ soldeInitial: 100, soldeFinal: 150, coherent: true })
  })

  it('rien ne change d’un solde daté d’aujourd’hui ou d’avant, ni sans les deux soldes d’un contrôle', () => {
    const avant = [{ date: '2026-12-01', montant: 500 }, { date: LE_20, montant: 607.5 }]
    expect(soldesAuJourDeLImport(avant, LE_20)).toEqual({ soldes: avant, ramene: null, sansControle: null })
    const seul = [{ date: '2026-12-31', montant: 607.5 }]
    expect(soldesAuJourDeLImport(seul, LE_20)).toEqual({ soldes: seul, ramene: null, sansControle: null })
    const trois = [{ date: '2026-12-01', montant: 1 }, { date: '2026-12-15', montant: 2 }, { date: '2026-12-31', montant: 3 }]
    expect(soldesAuJourDeLImport(trois, LE_20).soldes).toEqual(trois)
  })

  it('les deux soldes datés après aujourd’hui : aucun contrôle, et la phrase le dit', () => {
    const r = soldesAuJourDeLImport([{ date: '2026-12-21', montant: 500 }, { date: '2026-12-31', montant: 607.5 }], LE_20)
    expect(r).toEqual({ soldes: [], ramene: null, sansControle: { du: '2026-12-21', au: '2026-12-31' } })
    expect(phraseDuSoldeAuJourDeLImport(r)).toBe('Les deux soldes du fichier sont datés après aujourd’hui (du 21/12/2026 au 31/12/2026) : '
      + 'aucune période de ce relevé n’est encore passée, et aucun contrôle de solde n’est gardé pour lui.')
  })

  it('les deux soldes datés après aujourd’hui : « Aucune ligne de solde reconnue » ne se dit pas (diff-11#1, diff-22#1)', () => {
    const r = interpreterReleve([...EXPORT_DU_20.slice(1, 3), ['21/12/2026', 'SOLDE AU 21/12/2026', '500,00'],
      ['31/12/2026', 'SOLDE AU 31/12/2026', '607,50']], signe(), AUCUNE_DECISION, [], LE_20)
    expect(r.soldes).toHaveLength(2)
    expect(r.soldesDuControle).toEqual([])
    expect(phraseDesSoldesDuControle(r)).toBeNull()
    // Sans `sansControle`, la phrase de toujours.
    const sans = interpreterReleve(EXPORT_DU_20.slice(1, 3), signe(), AUCUNE_DECISION, [], LE_20)
    expect(phraseDesSoldesDuControle(sans)).toMatch(/^Aucune ligne de solde reconnue/)
  })

  it('rien de ramené : rien à dire', () => {
    expect(phraseDuSoldeAuJourDeLImport({ ramene: null, sansControle: null })).toBeNull()
  })
})

describe('l’import d’un CSV dont le solde de clôture est daté après aujourd’hui', () => {
  it('le contrôle s’arrête au jour de l’import, cohérent, et l’aperçu le dit', () => {
    const r = interpreterReleve(EXPORT_DU_20, signe(), AUCUNE_DECISION, [], LE_20)
    // Les lignes de solde du fichier restent telles quelles ; seul le contrôle reçoit la date ramenée.
    expect(r.soldes).toEqual([{ date: '2026-12-01', montant: 500 }, { date: '2026-12-31', montant: 607.5 }])
    expect(r.soldesDuControle).toEqual([{ date: '2026-12-01', montant: 500 }, { date: LE_20, montant: 607.5 }])
    expect(controlerSolde(r.soldesDuControle, r.operations)).toMatchObject({ dateInitiale: '2026-12-01', dateFinale: LE_20, coherent: true })
    expect(phraseDuSoldeAuJourDeLImport(r.soldesAuJour)).toBe(PHRASE)
  })

  it('le 31 décembre, le même fichier se contrôle jusqu’au 31, sans rien dire', () => {
    const r = interpreterReleve(EXPORT_DU_20, signe(), AUCUNE_DECISION, [], '2026-12-31')
    expect(controlerSolde(r.soldesDuControle, r.operations)?.dateFinale).toBe('2026-12-31')
    expect(phraseDuSoldeAuJourDeLImport(r.soldesAuJour)).toBeNull()
  })

  it('un CSV antichronologique dont l’ouverture est datée du jour même : le contrôle ramené boucle (diff-11#2)', () => {
    const rows = [
      ['31/12/2026', 'SOLDE AU 31/12/2026', '150,00'],
      ['20/12/2026', 'VIR CPAM', '50,00'],
      ['20/12/2026', 'SOLDE AU 20/12/2026', '100,00'],
    ]
    const r = interpreterReleve(rows, signe(), AUCUNE_DECISION, [], LE_20)
    expect(controlerSolde(r.soldesDuControle, r.operations)).toMatchObject({ soldeInitial: 100, soldeFinal: 150, coherent: true })
  })

  it('avec une opération datée à venir que le solde compte : le contrôle ramené ne boucle pas, et les deux phrases se disent', () => {
    const rows = [...EXPORT_DU_20.slice(0, 3), ['22/12/2026', 'PRLV EN ATTENTE', '-30,00'], ['31/12/2026', 'SOLDE AU 31/12/2026', '577,50']]
    const r = interpreterReleve(rows, signe(), AUCUNE_DECISION, [], LE_20)
    expect(controlerSolde(r.soldesDuControle, r.operations)).toMatchObject({ dateFinale: LE_20, coherent: false, ecart: 30 })
    expect(phraseDuControleSansLesDatesAVenir(r)).toMatch(/^Le solde de clôture du fichier compte déjà l’opération datée après aujourd’hui/)
    expect(phraseDuSoldeAuJourDeLImport(r.soldesAuJour)).toBe(PHRASE)
  })
})

describe('l’import d’un PDF dont la ligne de solde de clôture est datée après aujourd’hui', () => {
  const PDF = [
    { date: '2026-12-01', libelle: 'SOLDE AU 30/11/2026', montant: 500, estSolde: true },
    { date: '2026-12-05', libelle: 'CB PHARMACIE', montant: -12.5 },
    { date: '2026-12-18', libelle: 'VIR CPAM', montant: 120 },
    { date: '2026-12-31', libelle: 'SOLDE AU 31/12/2026', montant: 607.5, estSolde: true },
  ]
  it('les soldes cochés restent pour les compter, le contrôle reçoit la date ramenée, la phrase du CSV se dit', () => {
    const r = operationsDuPdf(PDF, LE_20)
    expect(r.soldes.map((x) => x.date)).toEqual(['2026-12-01', '2026-12-31'])
    expect(r.soldesDuControle.map((x) => x.date)).toEqual(['2026-12-01', LE_20])
    expect(controlerSolde(r.soldesDuControle, r.operations)).toMatchObject({ dateFinale: LE_20, coherent: true })
    expect(phraseDuSoldeAuJourDeLImport(r.soldesAuJour)).toBe(PHRASE)
    expect(phraseDuSoldeAuJourDeLImport(operationsDuPdf(PDF, '2026-12-31').soldesAuJour)).toBeNull()
  })
})
