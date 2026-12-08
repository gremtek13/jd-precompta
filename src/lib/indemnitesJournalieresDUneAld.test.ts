import { describe, expect, it } from 'vitest'
import type { MouvementBancaire } from './affectationBanque'
import { caseDuPoste } from './cases2035'
import {
  cibleDesIndemnitesJournalieres, detailDesIndemnitesJournalieres, indemnitesJournalieresAVerifier, INDEMNITES_NOMMEES,
  PHRASE_DU_CONTRAT_MADELIN,
  LIBELLE_INDEMNITES_JOURNALIERES_A_VERIFIER, POSTE_DES_INDEMNITES_JOURNALIERES, type PieceDeLIndemnite,
} from './indemnitesJournalieresDUneAld'
import { accorderLeGroupe } from './pluriel'
import type { Categorie, VentilationBancaire } from './types'

// NOT-075, SAN-044 : l'indemnité journalière d'une affection de longue durée n'est pas imposable (CGI, art. 154 bis A) ; le module
// nomme celles que la 2035 compte, il ne calcule rien.

function mouvement(o: Partial<MouvementBancaire>): MouvementBancaire {
  return {
    id: 'm', date: '2026-03-10', libelle: 'VIR CPAM IJ M. DUPONT', libelle_brut: null, montant: 1240, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: 'ij', taux_tva: null, prelevement_personnel: false, source_fichier: 'releve.csv',
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
    compte_bilan: null, declaration_tva_id: null, mode_reglement: null, ...o,
  }
}

function categorie(o: Partial<Categorie>): Categorie {
  return { id: 'ij', dossier_id: null, code: 'ij', libelle: 'Indemnités journalières', ordre: 1, compte_comptable: '791000', poste_2035: POSTE_DES_INDEMNITES_JOURNALIERES, ...o }
}

function piece(o: Partial<PieceDeLIndemnite>): PieceDeLIndemnite {
  return { id: 'p', date_piece: '2026-04-02', categorie_id: 'ij', montant_ttc: 620, ...o }
}

function ventilation(o: Partial<VentilationBancaire>): VentilationBancaire {
  return { id: 'v', dossier_id: 'd', ligne_bancaire_id: 'm', categorie_id: 'ij', part_personnelle: false, montant: 400, taux_tva: null, created_at: '2026-03-11T10:00:00Z', ...o }
}

const CATEGORIES = [
  categorie({}),
  categorie({ id: 'honoraires', code: 'honoraires', libelle: 'Honoraires', compte_comptable: '706000', poste_2035: 'Recettes' }),
  // Une catégorie de charge qu'on aurait mise sous le poste : une dépense n'est pas une indemnité reçue.
  categorie({ id: 'charge', code: 'charge', libelle: 'Prévoyance', compte_comptable: '646000', poste_2035: POSTE_DES_INDEMNITES_JOURNALIERES }),
]

const cherche = (o: {
  lignes?: MouvementBancaire[]; pieces?: PieceDeLIndemnite[]; ventilations?: VentilationBancaire[]
  mode?: 'tresorerie' | 'engagement'; frontiere?: string | null
} = {}) => indemnitesJournalieresAVerifier({
  mode: o.mode ?? 'tresorerie', lignes: o.lignes ?? [], ventilations: o.ventilations ?? [], categories: CATEGORIES,
  pieces: o.pieces ?? [], assujettiTva: false, frontiere: o.frontiere ?? null,
})

describe('indemnitesJournalieresAVerifier', () => {
  it('le poste est celui que la 2035 porte en AF (et en DB)', () => {
    expect(caseDuPoste(POSTE_DES_INDEMNITES_JOURNALIERES)?.code).toBe('AF')
  })

  it('nomme un mouvement affecté, une part ventilée et une pièce au poste, une fois chacun, triés par date', () => {
    const trouvees = cherche({
      lignes: [
        mouvement({ id: 'm1', date: '2026-05-04' }),
        mouvement({ id: 'm2', date: '2026-02-01', categorie_id: null, ventilee: true, montant: 900 }),
      ],
      ventilations: [ventilation({ ligne_bancaire_id: 'm2' }), ventilation({ id: 'v2', ligne_bancaire_id: 'm2', categorie_id: 'honoraires', montant: 500 })],
      pieces: [piece({}), piece({ id: 'p2', date_piece: null, montant_ttc: null })],
    })
    expect(trouvees).toEqual([
      { sorte: 'mouvement', id: 'm2', date: '2026-02-01', montant: 900, categorie: 'Indemnités journalières' },
      { sorte: 'piece', id: 'p', date: '2026-04-02', montant: 620, categorie: 'Indemnités journalières' },
      { sorte: 'mouvement', id: 'm1', date: '2026-05-04', montant: 1240, categorie: 'Indemnités journalières' },
      { sorte: 'piece', id: 'p2', date: null, montant: null, categorie: 'Indemnités journalières' },
    ])
  })

  it('ne nomme ni une autre recette, ni une charge sous le poste, ni un exercice validé, ni rien en engagement', () => {
    expect(cherche({ lignes: [mouvement({ categorie_id: 'honoraires' })] })).toEqual([])
    expect(cherche({ lignes: [mouvement({ categorie_id: 'charge', montant: -80 })], pieces: [piece({ categorie_id: 'charge' })] })).toEqual([])
    expect(cherche({ lignes: [mouvement({ date: '2025-12-31' })], pieces: [piece({ date_piece: '2025-06-01' })], frontiere: '2025-12-31' })).toEqual([])
    expect(cherche({ lignes: [mouvement({ date: '2026-01-02' })], frontiere: '2025-12-31' })).toHaveLength(1)
    expect(cherche({ lignes: [mouvement({})], mode: 'engagement' })).toEqual([])
  })

  it('la cible, le libellé et le détail : la règle, la question, jamais le libellé de la banque', () => {
    const une = cherche({ lignes: [mouvement({})] })
    expect(cibleDesIndemnitesJournalieres(une)).toBe('banque')
    expect(cibleDesIndemnitesJournalieres(cherche({ pieces: [piece({})] }))).toBe('pieces')
    expect(accorderLeGroupe(1, LIBELLE_INDEMNITES_JOURNALIERES_A_VERIFIER)).toBe(
      '1 indemnité journalière comptée en recette — celle d’une affection de longue durée n’est pas imposable')
    const detail = detailDesIndemnitesJournalieres(une)!
    expect(detail).toContain('CGI, art. 154 bis A')
    expect(detail).toContain('affection de longue durée')
    expect(detail).toMatch(/le mouvement du 10\/03\/2026 \(1\s240,00\s€, catégorie « Indemnités journalières »\)/)
    expect(detail).not.toMatch(/CPAM|DUPONT/)
    // COTIS6Q1-Q1 (B) : le contrat Madelin, imposable même à déduction plafonnée — et rien d'un contrat non déduit, sans source.
    expect(detail).toContain(PHRASE_DU_CONTRAT_MADELIN)
    expect(PHRASE_DU_CONTRAT_MADELIN).toContain('BOI-BNC-BASE-40-60-50-30, § 10')
    expect(detail).not.toMatch(/non déduit|pas été déduit/)
    expect(detailDesIndemnitesJournalieres([])).toBeUndefined()
    const beaucoup = cherche({ lignes: Array.from({ length: INDEMNITES_NOMMEES + 2 }, (_, i) => mouvement({ id: `m${i}` })) })
    expect(detailDesIndemnitesJournalieres(beaucoup)).toContain('et 2 de plus')
  })
})
