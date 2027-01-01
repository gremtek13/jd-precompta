import { describe, expect, it } from 'vitest'
import type { MouvementBancaire } from './affectationBanque'
import { caseDuPoste } from './cases2035'
import { POSTE_DES_INDEMNITES_JOURNALIERES } from './indemnitesJournalieresDUneAld'
import {
  cibleDesIndemnitesEnGainsDivers, detailDesIndemnitesEnGainsDivers, indemnitesJournalieresEnGainsDivers,
  INDEMNITES_EN_GAINS_DIVERS_NOMMEES, LIBELLE_INDEMNITES_EN_GAINS_DIVERS, porteLaMarqueDUneIndemnite, POSTE_DES_GAINS_DIVERS,
  type PieceDesGainsDivers,
} from './indemnitesJournalieresEnGainsDivers'
import { accorderLeGroupe } from './pluriel'
import type { Categorie, VentilationBancaire } from './types'

// IJ-GAINS-Q1 (A) : une indemnité journalière rangée en « Gains divers » compte en AF, pas en DB ; le module la nomme, il ne
// calcule rien.

function mouvement(o: Partial<MouvementBancaire>): MouvementBancaire {
  return {
    id: 'm', date: '2026-03-10', libelle: 'VIR CPAM DE PARIS', libelle_brut: null, montant: 1240, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: 'gd', taux_tva: null, prelevement_personnel: false, source_fichier: 'releve.csv',
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
    compte_bilan: null, declaration_tva_id: null, mode_reglement: null, ...o,
  }
}

function categorie(o: Partial<Categorie>): Categorie {
  return {
    id: 'gd', dossier_id: null, code: 'gains_divers', libelle: 'Gains divers (indemnités, remboursements d’assurance)', ordre: 91,
    compte_comptable: '758000', poste_2035: POSTE_DES_GAINS_DIVERS, ...o,
  }
}

function piece(o: Partial<PieceDesGainsDivers>): PieceDesGainsDivers {
  return { id: 'p', date_piece: '2026-04-02', tiers: 'CPAM des Yvelines', nom_fichier: 'attestation.pdf', categorie_id: 'gd', montant_ttc: 620, ...o }
}

function ventilation(o: Partial<VentilationBancaire>): VentilationBancaire {
  return { id: 'v', dossier_id: 'd', ligne_bancaire_id: 'm', categorie_id: 'gd', part_personnelle: false, montant: 400, taux_tva: null, created_at: '2026-03-11T10:00:00Z', ...o }
}

const CATEGORIES = [
  categorie({}),
  categorie({ id: 'ij', code: 'ij', libelle: 'Indemnités journalières', compte_comptable: '758100', poste_2035: POSTE_DES_INDEMNITES_JOURNALIERES }),
  categorie({ id: 'honoraires', code: 'honoraires', libelle: 'Honoraires', compte_comptable: '706000', poste_2035: 'Recettes' }),
  // Une charge sous le poste : un remboursement versé n'est pas une indemnité reçue.
  categorie({ id: 'charge', code: 'charge', libelle: 'Divers', compte_comptable: '628000', poste_2035: POSTE_DES_GAINS_DIVERS }),
]

const cherche = (o: {
  lignes?: MouvementBancaire[]; pieces?: PieceDesGainsDivers[]; ventilations?: VentilationBancaire[]
  mode?: 'tresorerie' | 'engagement'; frontiere?: string | null
} = {}) => indemnitesJournalieresEnGainsDivers({
  mode: o.mode ?? 'tresorerie', lignes: o.lignes ?? [], ventilations: o.ventilations ?? [], categories: CATEGORIES,
  pieces: o.pieces ?? [], assujettiTva: false, frontiere: o.frontiere ?? null,
})

describe('porteLaMarqueDUneIndemnite', () => {
  it('reconnaît la CPAM, IJ et les indemnités journalières, abrégées ou non, sans casse ni accents', () => {
    for (const t of ['VIR CPAM 75', 'PRESTATIONS IJ MARS', 'Indemnités journalières', 'IND JOURN 03/26', 'IND. JOURNALIERES',
      'INDEMN JOURN', 'indemnite journaliere', 'avis_cpam.pdf']) {
      expect(porteLaMarqueDUneIndemnite(t), t).toBe(true)
    }
  })
  it('ne reconnaît ni un mot qui les contient, ni une autre recette', () => {
    for (const t of ['VIR CPAMI', 'HIJACK', 'REMB ASSURANCE AXA', 'indemnité d’assurance', 'journal', null, undefined, '']) {
      expect(porteLaMarqueDUneIndemnite(t), String(t)).toBe(false)
    }
  })
})

describe('indemnitesJournalieresEnGainsDivers', () => {
  it('les deux postes sont ceux que la 2035 porte en AF', () => {
    expect(caseDuPoste(POSTE_DES_GAINS_DIVERS)?.code).toBe('AF')
    expect(caseDuPoste(POSTE_DES_INDEMNITES_JOURNALIERES)?.code).toBe('AF')
  })

  it('nomme un mouvement affecté, une part ventilée et une pièce marqués, une fois chacun, triés par date', () => {
    const trouvees = cherche({
      lignes: [
        mouvement({ id: 'm1', date: '2026-05-04' }),
        mouvement({ id: 'm2', date: '2026-02-01', categorie_id: null, ventilee: true, montant: 900, libelle: 'VIR', libelle_brut: 'IJ FEVRIER' }),
      ],
      ventilations: [ventilation({ ligne_bancaire_id: 'm2' }), ventilation({ id: 'v2', ligne_bancaire_id: 'm2', categorie_id: 'honoraires', montant: 500 })],
      pieces: [piece({}), piece({ id: 'p2', date_piece: null, montant_ttc: null, tiers: null, nom_fichier: 'ij.pdf' })],
    })
    expect(trouvees).toEqual([
      { sorte: 'mouvement', id: 'm2', date: '2026-02-01', montant: 900, categorie: 'Gains divers (indemnités, remboursements d’assurance)' },
      { sorte: 'piece', id: 'p', date: '2026-04-02', montant: 620, categorie: 'Gains divers (indemnités, remboursements d’assurance)' },
      { sorte: 'mouvement', id: 'm1', date: '2026-05-04', montant: 1240, categorie: 'Gains divers (indemnités, remboursements d’assurance)' },
      { sorte: 'piece', id: 'p2', date: null, montant: null, categorie: 'Gains divers (indemnités, remboursements d’assurance)' },
    ])
  })

  it('nomme une pièce que paie un mouvement marqué, même sans marque à elle', () => {
    const trouvees = cherche({
      lignes: [mouvement({ id: 'mp', categorie_id: null, piece_id: 'p', libelle: 'VIR CPAM' })],
      pieces: [piece({ tiers: 'Caisse', nom_fichier: 'scan.pdf' })],
    })
    expect(trouvees.map((t) => `${t.sorte}:${t.id}`)).toEqual(['piece:p'])
  })

  it('ne nomme ni une recette sans marque, ni un autre poste, ni une charge, ni un exercice validé, ni rien en engagement', () => {
    expect(cherche({ lignes: [mouvement({ libelle: 'REMB ASSURANCE AXA' })], pieces: [piece({ tiers: 'AXA' })] })).toEqual([])
    // Déjà au poste des indemnités journalières : c'est l'autre point (NOT-075) qui le lit.
    expect(cherche({ lignes: [mouvement({ categorie_id: 'ij' })], pieces: [piece({ categorie_id: 'ij' })] })).toEqual([])
    expect(cherche({ lignes: [mouvement({ categorie_id: 'honoraires' })] })).toEqual([])
    expect(cherche({ lignes: [mouvement({ categorie_id: 'charge', montant: -80 })], pieces: [piece({ categorie_id: 'charge' })] })).toEqual([])
    expect(cherche({ lignes: [mouvement({ date: '2025-12-31' })], pieces: [piece({ date_piece: '2025-06-01' })], frontiere: '2025-12-31' })).toEqual([])
    expect(cherche({ lignes: [mouvement({ date: '2026-01-02' })], frontiere: '2025-12-31' })).toHaveLength(1)
    expect(cherche({ lignes: [mouvement({})], mode: 'engagement' })).toEqual([])
    // Un mouvement non rapproché n'est pas compté par la 2035.
    expect(cherche({ lignes: [mouvement({ statut: 'non_rapprochee' })] })).toEqual([])
  })
})

describe('les mots du point', () => {
  it('le libellé s’accorde', () => {
    expect(accorderLeGroupe(1, LIBELLE_INDEMNITES_EN_GAINS_DIVERS)).toBe(
      '1 indemnité journalière probable rangée en gains divers — hors de la case DB')
    expect(accorderLeGroupe(2, LIBELLE_INDEMNITES_EN_GAINS_DIVERS)).toBe(
      '2 indemnités journalières probables rangées en gains divers — hors de la case DB')
  })

  it('le détail dit la règle et le geste, nomme les premières sans libellé ni tiers, et compte le reste', () => {
    expect(detailDesIndemnitesEnGainsDivers([])).toBeUndefined()
    const sept = Array.from({ length: 7 }, (_, i) => ({
      sorte: 'mouvement' as const, id: `m${i}`, date: `2026-0${i + 1}-15`, montant: 100 + i, categorie: 'Gains divers',
    }))
    const detail = detailDesIndemnitesEnGainsDivers(sept)!
    expect(detail).toContain('AF seulement')
    expect(detail).toContain('« Indemnités journalières », que la 2035 porte en AF et en DB')
    expect(detail).toContain('le mouvement du 15/01/2026')
    expect(detail.match(/le mouvement du/g)).toHaveLength(INDEMNITES_EN_GAINS_DIVERS_NOMMEES)
    expect(detail).toMatch(/; et 2 de plus\.$/)
    expect(detail).not.toContain('CPAM')
    expect(detailDesIndemnitesEnGainsDivers([{ sorte: 'piece', id: 'p', date: null, montant: null, categorie: 'Gains divers' }]))
      .toContain('la pièce sans date (montant non lu, catégorie « Gains divers »)')
  })

  it('la cible : Banque dès qu’un mouvement est nommé, sinon les pièces', () => {
    expect(cibleDesIndemnitesEnGainsDivers([{ sorte: 'piece', id: 'p', date: null, montant: null, categorie: 'x' }])).toBe('pieces')
    expect(cibleDesIndemnitesEnGainsDivers([
      { sorte: 'piece', id: 'p', date: null, montant: null, categorie: 'x' },
      { sorte: 'mouvement', id: 'm', date: null, montant: 1, categorie: 'x' },
    ])).toBe('banque')
  })
})

describe('Filet du 01/01/2027 — les indemnités en gains divers (filet-attentions-charges#2, #4)', () => {
  it('une pièce se nomme quand seul le libellé brut du mouvement qui la paie porte la marque (filet-attentions-charges#2)', () => {
    const trouvees = cherche({
      lignes: [mouvement({ id: 'mp', categorie_id: null, piece_id: 'p', libelle: 'VIR', libelle_brut: 'VIR CPAM 78 IJ' })],
      pieces: [piece({ tiers: 'Caisse', nom_fichier: 'scan.pdf' })],
    })
    expect(trouvees.map((t) => `${t.sorte}:${t.id}`)).toEqual(['piece:p'])
  })
  it('à date égale, l’identifiant départage, quel que soit l’ordre d’entrée (filet-attentions-charges#4)', () => {
    // La pièce par défaut est datée du 02/04/2026, comme le mouvement.
    expect(cherche({ lignes: [mouvement({ id: 'b', date: '2026-04-02' })], pieces: [piece({ id: 'a' })] }).map((t) => t.id))
      .toEqual(['a', 'b'])
  })
})
