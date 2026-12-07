import { describe, expect, it } from 'vitest'
import {
  echeancesDeLaDas2, prochainesEcheancesDeLaDas2,
  ETAT_DAS2_OFFERT, MILLESIMES_DAS2, beneficiairesADeclarerAvantLaDateLimite, calculerEtatDas2, detailDuPointDas2,
  PHRASE_DU_MEME_BENEFICIAIRE, etatDas2EnCsv, millesimeDas2, natureDuPoste, pairesPeutEtreLeMeme, phraseDuMemeBeneficiaire,
  phraseDuMillesime, phrasesDuTotalDas2, type EntreesDas2, type EtatDas2,
  phraseDesPiecesAValiderDas2, piecesAValiderSousLaDas2,
} from './etatDas2'
import { paiementsDesPieces, type LignePayante, type PartPayeeParLaCaisse } from './rattachement'
import { deuxiemeJourOuvreApresLePremierMai, prochainesEcheances } from './echeancesFiscales'

type PieceDas2Entree = EntreesDas2['pieces'][number]

const RETRO = 'cat-retro'
const HONO = 'cat-hono'
const LOYER = 'cat-loyer'
const categories = [
  { id: RETRO, poste_2035: 'Honoraires rétrocédés' },
  { id: HONO, poste_2035: 'Honoraires ne constituant pas des rétrocessions' },
  { id: LOYER, poste_2035: 'Loyer et charges locatives' },
]

let n = 0
function piece(p: Partial<PieceDas2Entree>): PieceDas2Entree {
  n++
  return {
    id: `p${n}`, tiers: 'Claire Martin', date_piece: '2025-03-01', montant_ttc: 1000, type_piece: 'achat', statut: 'validee',
    categorie_id: RETRO, created_at: '2025-03-02T10:00:00Z', identite_siren_vendeur: null, ...p,
  }
}
function paye(p: PieceDas2Entree, date: string, montant = -(p.montant_ttc ?? 0)): LignePayante {
  return { id: `m-${p.id}-${date}-${montant}`, piece_id: p.id, date, montant, statut: 'rapprochee', reglement_groupe: false, encaissements_de_factures: false }
}
function entrees(pieces: PieceDas2Entree[], lignes: LignePayante[], annee = 2025, caisse: PartPayeeParLaCaisse[] = []): EntreesDas2 {
  return { annee, pieces, categories, paiements: paiementsDesPieces(lignes, [], [], caisse), motifDeLecture: null }
}
function calcule(e: EtatDas2): Extract<EtatDas2, { etat: 'calcule' }> {
  if (e.etat !== 'calcule') throw new Error(`état ${e.etat}`)
  return e
}

describe('la table des millésimes', () => {
  it('2 400 € depuis les versements de 2024, 1 200 € avant, chaque ligne avec sa source', () => {
    expect(millesimeDas2(2023)?.seuil).toBe(1_200)
    expect(millesimeDas2(2024)?.seuil).toBe(2_400)
    expect(millesimeDas2(2026)?.seuil).toBe(2_400)
    expect(millesimeDas2(2030)).toBeNull()
    for (const m of MILLESIMES_DAS2) {
      expect(m.source).toMatch(/BOI-BIC-DECLA-30-70-20/)
      expect(m.datePrincipe).toBe(`${m.annee + 1}-01-31`)
      expect(m.dateLimite).toBe(deuxiemeJourOuvreApresLePremierMai(m.annee + 1))
    }
    expect(millesimeDas2(2025)?.dateLimite).toBe('2026-05-05')
  })
  it('la phrase dit le seuil, la source et la date retenue', () => {
    const phrase = phraseDuMillesime(millesimeDas2(2025)!)
    expect(phrase).toContain('2\u202f400\u00a0€')
    expect(phrase).toContain('05/05/2026')
    expect(phrase).toContain('§ 140')
  })
  it('le drapeau est levé', () => expect(ETAT_DAS2_OFFERT).toBe(true))
})

describe('la nature d’un poste', () => {
  it('les rétrocessions par leur case, les honoraires par leur poste exact', () => {
    expect(natureDuPoste('Honoraires rétrocédés')).toBe('retrocessions')
    expect(natureDuPoste('Rétrocessions')).toBe('retrocessions')
    expect(natureDuPoste('Honoraires ne constituant pas des rétrocessions')).toBe('honoraires')
    expect(natureDuPoste('Honoraires')).toBeNull()
    expect(natureDuPoste('Entretien et réparations')).toBeNull()
    expect(natureDuPoste('Redevances de collaboration')).toBeNull()
    expect(natureDuPoste(null)).toBeNull()
  })
})

describe('l’état d’une année', () => {
  it('regroupe par bénéficiaire le TTC versé, au-dessus et en dessous du seuil', () => {
    const r1 = piece({ montant_ttc: 1500 })
    const r2 = piece({ montant_ttc: 1200, date_piece: '2025-06-01' })
    const h1 = piece({ tiers: 'Cabinet Dupuis expertise', categorie_id: HONO, montant_ttc: 1800 })
    const etat = calcule(calculerEtatDas2(entrees([r1, r2, h1], [paye(r1, '2025-03-10'), paye(r2, '2025-06-10'), paye(h1, '2025-04-01')])))
    expect(etat.aDeclarer.map((b) => [b.cle, b.retrocessionsCentimes, b.honorairesCentimes, b.totalCentimes]))
      .toEqual([['claire', 270_000, 0, 270_000]])
    expect(etat.pourMemoire.map((b) => [b.cle, b.noms, b.totalCentimes])).toEqual([['dupuis', ['Cabinet Dupuis expertise'], 180_000]])
    expect(etat.totalCentimes).toBe(450_000)
    expect(etat.aDeclarer[0].aSaisir).toEqual(['profession', 'adresse', 'SIRET'])
  })
  it('l’en-tête : le nombre à déclarer et leur somme, puis le total de l’année dit pour ce qu’il est (DEMO10)', () => {
    const r1 = piece({ montant_ttc: 3000 })
    const h1 = piece({ tiers: 'Formation Gestes Fictive', categorie_id: HONO, montant_ttc: 450 })
    const etat = calcule(calculerEtatDas2(entrees([r1, h1], [paye(r1, '2025-03-10'), paye(h1, '2025-04-01')])))
    // Avant : « 1 bénéficiaire à déclarer — total versé sous ces catégories : 3 450,00 € », lu comme la somme à déclarer.
    expect(phrasesDuTotalDas2(etat)).toEqual({ nombre: '1 bénéficiaire à déclarer', suite: ', pour 3\u202f000,00\u00a0€. Total versé '
      + 'en 2025 sous ces deux catégories, tous bénéficiaires confondus (pour mémoire et sans bénéficiaire lu compris) : 3\u202f450,00\u00a0€.' })
    // Tout le versé est à déclarer : le total ne redit pas la même somme.
    const seul = calcule(calculerEtatDas2(entrees([r1], [paye(r1, '2025-03-10')])))
    expect(phrasesDuTotalDas2(seul)).toEqual({ nombre: '1 bénéficiaire à déclarer', suite: ', pour 3\u202f000,00\u00a0€.' })
    // Rien à déclarer : le nombre, puis le total.
    const aucun = calcule(calculerEtatDas2(entrees([h1], [paye(h1, '2025-04-01')])))
    expect(phrasesDuTotalDas2(aucun).nombre).toBe('Aucun bénéficiaire à déclarer')
    expect(phrasesDuTotalDas2(aucun).suite).toMatch(/^\. Total versé en 2025 .* : 450,00\u00a0€\.$/)
    // Deux à déclarer : le pluriel, la somme des deux.
    const r2 = piece({ tiers: 'Ergonome Conseil Imaginaire', montant_ttc: 2500 })
    const deux = calcule(calculerEtatDas2(entrees([r1, r2], [paye(r1, '2025-03-10'), paye(r2, '2025-05-10')])))
    expect(phrasesDuTotalDas2(deux)).toEqual({ nombre: '2 bénéficiaires à déclarer', suite: ', pour 5\u202f500,00\u00a0€.' })
  })
  it('compte à la date du paiement : une facture de décembre payée en janvier part l’année suivante', () => {
    const p = piece({ montant_ttc: 3000, date_piece: '2025-12-20' })
    const lignes = [paye(p, '2026-01-05')]
    expect(calcule(calculerEtatDas2(entrees([p], lignes, 2025))).aDeclarer).toHaveLength(0)
    expect(calcule(calculerEtatDas2(entrees([p], lignes, 2026))).aDeclarer.map((b) => b.totalCentimes)).toEqual([300_000])
  })
  it('exactement le seuil reste pour mémoire : seules les sommes SUPÉRIEURES se déclarent', () => {
    const p = piece({ montant_ttc: 2400 })
    const etat = calcule(calculerEtatDas2(entrees([p], [paye(p, '2025-03-05')])))
    expect(etat.aDeclarer).toHaveLength(0)
    expect(etat.pourMemoire.map((b) => b.totalCentimes)).toEqual([240_000])
  })
  it('une pièce sans bénéficiaire lu est comptée à part, jamais additionnée à un autre', () => {
    const a = piece({ montant_ttc: 2000 })
    const b = piece({ tiers: null, montant_ttc: 900 })
    const etat = calcule(calculerEtatDas2(entrees([a, b], [paye(a, '2025-02-01'), paye(b, '2025-02-02')])))
    expect(etat.pourMemoire.map((x) => x.totalCentimes)).toEqual([200_000])
    expect(etat.aDeclarer).toHaveLength(0)
    expect(etat.sansBeneficiaire.map((x) => [x.id, x.centimes])).toEqual([[b.id, 90_000]])
    expect(etat.totalCentimes).toBe(290_000)
  })
  it('une pièce que rien ne paie n’est pas une somme versée : dite à part, jamais comptée', () => {
    const p = piece({ montant_ttc: 5000 })
    const etat = calcule(calculerEtatDas2(entrees([p], [])))
    expect(etat.aDeclarer).toHaveLength(0)
    expect(etat.pourMemoire).toHaveLength(0)
    expect(etat.sansPaiementConnu.map((x) => x.id)).toEqual([p.id])
    expect(etat.totalCentimes).toBe(0)
  })
  it('un paiement partiel ne compte que sa part ; le reste se dit sans paiement connu', () => {
    const p = piece({ montant_ttc: 4000 })
    const etat = calcule(calculerEtatDas2(entrees([p], [paye(p, '2025-05-01', -1000)])))
    expect(etat.pourMemoire.map((b) => b.totalCentimes)).toEqual([100_000])
    expect(etat.sansPaiementConnu.map((x) => x.id)).toEqual([p.id])
  })
  it('un paiement rejeté ne verse rien', () => {
    const p = piece({ montant_ttc: 3000 })
    const etat = calcule(calculerEtatDas2(entrees([p], [paye(p, '2025-05-01'), paye(p, '2025-05-03', 3000)])))
    expect(etat.aDeclarer).toHaveLength(0)
    expect(etat.pourMemoire).toHaveLength(0)
  })
  it('un paiement par la caisse verse aussi, à sa date', () => {
    const p = piece({ montant_ttc: 2500 })
    const caisse = [{ operation_caisse_id: 'op1', piece_id: p.id, date: '2025-07-01', montant: -2500 }]
    expect(calcule(calculerEtatDas2(entrees([p], [], 2025, caisse))).aDeclarer.map((b) => b.totalCentimes)).toEqual([250_000])
  })
  it('écarte les ventes, les pièces à valider et les autres postes', () => {
    const vente = piece({ type_piece: 'vente', montant_ttc: 9000 })
    const aValider = piece({ statut: 'a_valider', montant_ttc: 9000 })
    const loyer = piece({ categorie_id: LOYER, montant_ttc: 9000 })
    const sansCategorie = piece({ categorie_id: null, montant_ttc: 9000 })
    const lignes = [vente, aValider, loyer, sansCategorie].map((p) => paye(p, '2025-03-03'))
    const etat = calcule(calculerEtatDas2(entrees([vente, aValider, loyer, sansCategorie], lignes)))
    expect(etat.aDeclarer).toHaveLength(0)
    expect(etat.pourMemoire).toHaveLength(0)
    expect(etat.totalCentimes).toBe(0)
  })
  it('une pièce payée sans montant se dit, sans rien compter', () => {
    const p = piece({ montant_ttc: null })
    const etat = calcule(calculerEtatDas2(entrees([p], [{ ...paye(p, '2025-03-03', -100) }])))
    expect(etat.sansMontant.map((x) => x.id)).toEqual([p.id])
    expect(etat.totalCentimes).toBe(0)
  })
  it('une clé qui réunit plusieurs noms le dit ; un SIREN lu se rappelle', () => {
    const a = piece({ tiers: 'Claire Martin', montant_ttc: 1500, identite_siren_vendeur: '123456789' })
    const b = piece({ tiers: 'Claire Dubois', montant_ttc: 1500, identite_siren_vendeur: '123456789' })
    const etat = calcule(calculerEtatDas2(entrees([a, b], [paye(a, '2025-03-03'), paye(b, '2025-03-04')])))
    expect(etat.aDeclarer).toHaveLength(1)
    expect(etat.aDeclarer[0].noms).toEqual(['Claire Dubois', 'Claire Martin'])
    expect(etat.aDeclarer[0].plusieursNoms).toBe(true)
    expect(etat.aDeclarer[0].sirenLu).toBe('123456789')
  })
  it('un millésime sans seuil ne classe rien ; une lecture partielle ne rend aucun état', () => {
    const p = piece({ montant_ttc: 3000, date_piece: '2030-02-01' })
    expect(calculerEtatDas2(entrees([p], [paye(p, '2030-02-02')], 2030))).toEqual({ etat: 'sans_seuil', annee: 2030 })
    expect(calculerEtatDas2({ ...entrees([p], []), motifDeLecture: 'les pièces : lecture incomplète' }))
      .toEqual({ etat: 'illisible', motif: 'les pièces : lecture incomplète' })
  })
})

describe('l’export CSV', () => {
  it('porte le BOM, l’en-tête et chaque ligne de l’état entier', () => {
    const a = piece({ montant_ttc: 3000 })
    const b = piece({ tiers: 'Cabinet Dupuis ; associés', categorie_id: HONO, montant_ttc: 800 })
    const c = piece({ tiers: null, montant_ttc: 100 })
    const etat = calcule(calculerEtatDas2(entrees([a, b, c], [paye(a, '2025-03-01'), paye(b, '2025-03-02'), paye(c, '2025-03-03')])))
    const csv = etatDas2EnCsv(etat)
    expect(csv.startsWith('\uFEFFStatut;')).toBe(true)
    const lignes = csv.trimEnd().split('\r\n')
    expect(lignes).toHaveLength(4)
    expect(lignes[0].endsWith(';À saisir;Peut-être le même bénéficiaire')).toBe(true)
    expect(lignes[1]).toBe('À déclarer;claire;Claire Martin;3000,00;0,00;3000,00;;profession, adresse, SIRET;')
    expect(lignes[2]).toContain('"Cabinet Dupuis ; associés"')
    expect(lignes[3].startsWith('Sans bénéficiaire lu;')).toBe(true)
  })
})

describe('peut-être le même bénéficiaire, sous deux clés', () => {
  // « MARTIN Claire » se range sous « martin », « Dr Claire Martin » sous « claire » : deux lignes de 1 500 €, chacune sous le seuil
  // de 2 400 €, qui, réunies, le dépassent. L'état les SIGNALE, ne les réunit pas.
  const a = piece({ tiers: 'MARTIN Claire', montant_ttc: 1500 })
  const b = piece({ tiers: 'Dr Claire Martin', categorie_id: HONO, montant_ttc: 1500 })
  const c = piece({ tiers: 'Cabinet Dupuis expertise', montant_ttc: 500 })
  const etat = calcule(calculerEtatDas2(entrees([a, b, c], [paye(a, '2025-03-01'), paye(b, '2025-04-01'), paye(c, '2025-05-01')])))
  const ligneDe = (cle: string) => [...etat.aDeclarer, ...etat.pourMemoire].find((x) => x.cle === cle)!

  it('deux lignes de 1 500 € signalées l’une à l’autre : réunies 3 000 €, au-dessus du seuil ; rien ne se réunit', () => {
    expect(etat.aDeclarer).toHaveLength(0)
    expect(etat.pourMemoire.map((x) => [x.cle, x.totalCentimes])).toEqual([['claire', 150_000], ['martin', 150_000], ['dupuis', 50_000]])
    expect(ligneDe('martin').peutEtreLeMeme).toEqual([
      { cle: 'claire', noms: ['Dr Claire Martin'], motsCommuns: ['claire', 'martin'], reunisCentimes: 300_000, auDessusDuSeuil: true },
    ])
    expect(ligneDe('claire').peutEtreLeMeme.map((x) => [x.cle, x.reunisCentimes, x.auDessusDuSeuil])).toEqual([['martin', 300_000, true]])
    expect(ligneDe('dupuis').peutEtreLeMeme).toEqual([])
    expect(pairesPeutEtreLeMeme(etat)).toEqual({ paires: 1, auDessusDuSeuil: 1 })
  })
  it('la phrase de la ligne dit la somme réunie et le seuil ; la phrase commune dit la limite des homonymes', () => {
    expect(phraseDuMemeBeneficiaire(ligneDe('martin'))).toBe(
      'Peut-être le même bénéficiaire que « Dr Claire Martin » (mot commun : claire, martin) — réunies : 3\u202f000,00\u00a0€, au-dessus du seuil.',
    )
    expect(phraseDuMemeBeneficiaire(ligneDe('dupuis'))).toBeNull()
    expect(PHRASE_DU_MEME_BENEFICIAIRE).toMatch(/homonymes/)
    expect(PHRASE_DU_MEME_BENEFICIAIRE).toMatch(/Rien n’est réuni/)
  })
  it('le CSV porte la même attention dans sa colonne', () => {
    const lignes = etatDas2EnCsv(etat).trimEnd().split('\r\n')
    expect(lignes.find((l) => l.includes(';martin;'))).toBe(
      'Pour mémoire;martin;MARTIN Claire;1500,00;0,00;1500,00;;profession, adresse, SIRET;'
      + 'peut-être le même bénéficiaire que « Dr Claire Martin » (mot commun : claire, martin) — réunies : 3000,00 €, au-dessus du seuil',
    )
    expect(lignes.find((l) => l.includes(';dupuis;'))!.endsWith('SIRET;')).toBe(true)
  })
  it('réunies sous le seuil, elles le disent ; exactement le seuil reste dessous', () => {
    const x = piece({ tiers: 'MARTIN Claire', montant_ttc: 1200 })
    const y = piece({ tiers: 'Dr Claire Martin', montant_ttc: 1200 })
    const e = calcule(calculerEtatDas2(entrees([x, y], [paye(x, '2025-03-01'), paye(y, '2025-04-01')])))
    expect(e.pourMemoire.map((l) => l.peutEtreLeMeme.map((m) => [m.reunisCentimes, m.auDessusDuSeuil]))).toEqual([[[240_000, false]], [[240_000, false]]])
    expect(pairesPeutEtreLeMeme(e)).toEqual({ paires: 1, auDessusDuSeuil: 0 })
  })
  it('un titre seul ne rapproche pas ; deux homonymes, si', () => {
    // Le titre en tête, « Docteur Paul Lenoir » se range sous « docteur » (la clé de toute l'application, inchangée) ; « Paul
    // Lenoir » (clé « paul ») partage avec lui « lenoir » et « paul », jamais « docteur ». « Blanc Hugo, docteur » et « Roux Anne,
    // docteur » ne partagent que leur titre : rien ne se signale. Deux homonymes, « Lenoir Marc » et « Lenoir Sophie », si.
    const x = piece({ tiers: 'Docteur Paul Lenoir', montant_ttc: 1000 })
    const y = piece({ tiers: 'Paul Lenoir', montant_ttc: 1000 })
    const z = piece({ tiers: 'Blanc Hugo, docteur', montant_ttc: 1000 })
    const w = piece({ tiers: 'Roux Anne, docteur', montant_ttc: 1000 })
    const e = calcule(calculerEtatDas2(entrees([x, y, z, w], [x, y, z, w].map((p) => paye(p, '2025-03-01')))))
    const parCle = new Map(e.pourMemoire.map((l) => [l.cle, l]))
    expect(parCle.get('paul')!.peutEtreLeMeme.map((m) => [m.cle, m.motsCommuns])).toEqual([['docteur', ['lenoir', 'paul']]])
    expect(parCle.get('blanc')!.peutEtreLeMeme).toEqual([])
    expect(parCle.get('roux')!.peutEtreLeMeme).toEqual([])
    const h1 = piece({ tiers: 'Lenoir Marc', montant_ttc: 1000 })
    const h2 = piece({ tiers: 'Lenoir Sophie', montant_ttc: 1000 })
    const h3 = piece({ tiers: 'Sophie Lenoir', montant_ttc: 1000 })
    const homonymes = calcule(calculerEtatDas2(entrees([h1, h2, h3], [h1, h2, h3].map((p) => paye(p, '2025-03-01')))))
    // « Lenoir Marc » et « Lenoir Sophie » ont la même clé (« lenoir ») : une ligne, qui le dit ; « Sophie Lenoir » s'y signale.
    expect(homonymes.pourMemoire.map((l) => [l.cle, l.plusieursNoms, l.peutEtreLeMeme.map((m) => m.cle)]))
      .toEqual([['lenoir', true, ['sophie']], ['sophie', false, ['lenoir']]])
  })
})

describe('l’attention de la Vue d’ensemble', () => {
  const p = piece({ montant_ttc: 3000 })
  const etat = calculerEtatDas2(entrees([p], [paye(p, '2025-03-01')]))
  it('compte les bénéficiaires à déclarer jusqu’à la date limite retenue, puis se tait', () => {
    expect(beneficiairesADeclarerAvantLaDateLimite(etat, '2026-01-10')).toBe(1)
    expect(beneficiairesADeclarerAvantLaDateLimite(etat, '2026-05-05')).toBe(1)
    expect(beneficiairesADeclarerAvantLaDateLimite(etat, '2026-05-06')).toBe(0)
    expect(beneficiairesADeclarerAvantLaDateLimite({ etat: 'illisible', motif: 'x' }, '2026-01-10')).toBe(0)
    expect(beneficiairesADeclarerAvantLaDateLimite({ etat: 'sans_seuil', annee: 2030 }, '2031-01-10')).toBe(0)
  })
  it('le détail nomme le bénéficiaire, sa somme et la date', () => {
    expect(detailDuPointDas2(etat)).toContain('Claire Martin')
    expect(detailDuPointDas2(etat)).toContain('05/05/2026')
    // GRP-054 (lib/sanctionsDeLaDas2.ts) : l'amende du défaut, 50 % des 3 000 € à déclarer.
    expect(detailDuPointDas2(etat)).toContain('l’amende est de 50 % des sommes non déclarées (CGI, art. 1736, I-1), soit 1\u202f500,00\u00a0€')
  })
})

// LA DAS2 AU CALENDRIER DU CABINET (comparaison n° 5, CHG-026) : la date de l'état préparatoire, le seuil de sa table, au cabinet
// seul — jamais dans `prochainesEcheances`, que « Mon échéancier » du client relaie.
describe('echeancesDeLaDas2', () => {
  it('pose la DAS2 des versements de l’année d’avant à la date que l’état retient, sous son seuil', () => {
    const [e, ...autres] = echeancesDeLaDas2(2027)
    expect(autres).toEqual([])
    expect(e.id).toBe('das2-2027')
    expect(e.impot).toBe('DAS2')
    expect(e.date).toBe(millesimeDas2(2026)!.dateLimite)
    expect(e.date).toBe('2027-05-04') // le 1er mai 2027 est un samedi : lundi 3, mardi 4
    expect(e.libelle).toBe('DAS2 des honoraires, commissions et rétrocessions versés en 2026 (DAS2-T-SD)')
    expect(e.condition).toMatch(/versés en 2026 à des personnes qui ne sont pas des salariés/)
    expect(e.condition).toMatch(/sommes supérieures à 2\u202f400\u00a0€ versées dans l’année à un même bénéficiaire \(BOI-BIC-DECLA-30-70-20/)
    expect(e.condition).toMatch(/En principe en janvier 2027/)
    // BOI-BIC-DECLA-30-70-20, § 400 : la limite d'un employeur par la DSN, avant la date retenue ; hors DSN ; à défaut.
    expect(e.condition).toMatch(/Un employeur qui la souscrit par la DSN a, par tolérance, jusqu’à la DSN déposée en avril 2027, avant cette date ; hors DSN, en même temps que la déclaration de résultats, ou, sans déclaration de résultats, au plus tard le deuxième jour ouvré suivant le 1er mai \(BOI-BIC-DECLA-30-70-20, § 400\)\.$/)
  })

  it('lit le seuil de la table qu’on lui passe, et dit l’année sans seuil connu sans perdre la date', () => {
    expect(echeancesDeLaDas2(2024)[0].condition).toMatch(/supérieures à 1\u202f200\u00a0€/)
    const table = [{ ...millesimeDas2(2026)!, seuil: 3_000 }]
    expect(echeancesDeLaDas2(2027, table)[0].condition).toMatch(/supérieures à 3\u202f000\u00a0€/)
    const sansSeuil = echeancesDeLaDas2(2027, [])[0]
    expect(sansSeuil.date).toBe(deuxiemeJourOuvreApresLePremierMai(2027))
    expect(sansSeuil.condition).toMatch(/Aucun seuil n’est connu de l’application pour les versements de 2026/)
    expect(sansSeuil.condition).not.toMatch(/supérieures à/)
  })

  it('ne garde que les douze mois à venir, le jour même compris, et reste hors du calendrier du client', () => {
    expect(prochainesEcheancesDeLaDas2('2026-12-04').map((e) => e.id)).toEqual(['das2-2027'])
    // La DAS2 de 2025 au 5 mai 2026 (le 1er est un vendredi), celle de 2026 au 4 mai 2027 : la fenêtre de 365 jours exclut sa
    // borne de fin (le 4 mai 2026, la seconde n'y entre pas), garde le jour même, et laisse la première derrière elle le lendemain.
    expect(prochainesEcheancesDeLaDas2('2026-05-04').map((e) => e.id)).toEqual(['das2-2026'])
    expect(prochainesEcheancesDeLaDas2('2026-05-05').map((e) => e.id)).toEqual(['das2-2026', 'das2-2027'])
    expect(prochainesEcheancesDeLaDas2('2026-05-06').map((e) => e.id)).toEqual(['das2-2027'])
    expect(prochainesEcheances('2026-12-04').some((e) => e.impot === 'DAS2')).toBe(false)
  })
})

describe('les pièces à valider, dites à part (DAS2-Q5 (B))', () => {
  const categories = [{ id: 'c-hon', poste_2035: 'Honoraires ne constituant pas des rétrocessions' }, { id: 'c-autre', poste_2035: 'Achats' }]
  const p = (o: Partial<{ statut: 'a_valider' | 'validee'; type_piece: 'depense' | 'vente'; categorie_id: string | null; date_piece: string | null }>) => ({
    statut: 'a_valider' as const, type_piece: 'depense' as const, categorie_id: 'c-hon', date_piece: '2026-05-02', ...o,
  })
  it('compte les seules pièces à valider de l’année sous ces catégories, et le dit sans les compter dans l’état', () => {
    const n = piecesAValiderSousLaDas2({ annee: 2026, categories, pieces: [
      p({}), p({ categorie_id: 'c-autre' }), p({ date_piece: '2025-12-31' }), p({ statut: 'validee' }), p({ type_piece: 'vente' }), p({ date_piece: null }),
    ] })
    expect(n).toBe(1)
    expect(phraseDesPiecesAValiderDas2(1)).toBe('1 pièce à valider sous ces catégories, datée de l’année, n’est pas comptée : '
      + 'une pièce à valider ne compte pas, comme dans la 2035.')
    expect(phraseDesPiecesAValiderDas2(2)).toMatch(/^2 pièces à valider sous ces catégories, datées de l’année, ne sont pas comptées/)
  })
  it('se tait sur zéro et sur une lecture partielle', () => {
    expect(piecesAValiderSousLaDas2({ annee: 2026, categories, pieces: null })).toBeNull()
    expect(phraseDesPiecesAValiderDas2(null)).toBeNull()
    expect(phraseDesPiecesAValiderDas2(0)).toBeNull()
  })
})
