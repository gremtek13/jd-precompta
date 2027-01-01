import { describe, expect, it } from 'vitest'
import type { MouvementBancaire } from './affectationBanque'
import type { PieceDeLAmende } from './amendesEnCharge'
import {
  assurancesVieEnCharge, cibleDesAssurancesVie, detailDesAssurancesVieEnCharge, LIBELLE_ASSURANCES_VIE_EN_CHARGE,
  porteLaMarqueDUneAssuranceVie, porteLaMarqueDUneAssuranceVieAConfirmer, assurancesVieAConfirmer,
} from './assurancesVieEnCharge'
import { accorderLeGroupe } from './pluriel'
import type { Categorie, VentilationBancaire } from './types'

// Les assurances-vie classées en charge (BNC-066, FRA-048) : le module nomme, il ne calcule rien de la 2035.

function mouvement(o: Partial<MouvementBancaire>): MouvementBancaire {
  return {
    id: 'm', date: '2026-03-10', libelle: 'PRLV SEPA PREDICA ASSURANCE VIE', libelle_brut: null, montant: -150, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: 'assurance', taux_tva: null, prelevement_personnel: false, source_fichier: 'releve.csv',
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
    compte_bilan: null, declaration_tva_id: null, mode_reglement: null, ...o,
  }
}

function categorie(o: Partial<Categorie>): Categorie {
  return { id: 'assurance', dossier_id: null, code: 'assurance', libelle: 'Assurances', ordre: 1, compte_comptable: '616000', poste_2035: 'Primes d\'assurances', ...o }
}

function piece(o: Partial<PieceDeLAmende>): PieceDeLAmende {
  return { id: 'p', date_piece: '2026-04-02', tiers: 'Échéancier assurance-vie', nom_fichier: 'scan.pdf', categorie_id: 'assurance', montant_ttc: 100, ...o }
}

function ventilation(o: Partial<VentilationBancaire>): VentilationBancaire {
  return { id: 'v', dossier_id: 'd', ligne_bancaire_id: 'm', categorie_id: 'assurance', part_personnelle: false, montant: -50, taux_tva: null, created_at: '2026-03-11T10:00:00Z', ...o }
}

const CATEGORIES = [categorie({}), categorie({ id: 'honoraires', libelle: 'Honoraires', compte_comptable: '706000', poste_2035: 'Recettes' })]

const cherche = (o: {
  lignes?: MouvementBancaire[]; pieces?: PieceDeLAmende[]; ventilations?: VentilationBancaire[]
  mode?: 'tresorerie' | 'engagement'; frontiere?: string | null
} = {}) => assurancesVieEnCharge({
  mode: o.mode ?? 'tresorerie', lignes: o.lignes ?? [], ventilations: o.ventilations ?? [], categories: CATEGORIES,
  pieces: o.pieces ?? [], assujettiTva: false, frontiere: o.frontiere ?? null,
})

describe('porteLaMarqueDUneAssuranceVie', () => {
  it('reconnaît « assurance vie » et ses abréviations de relevé, sans casse ni accents', () => {
    for (const t of ['PRLV ASSURANCE VIE', 'Assurance-vie', 'assurances sur la vie', 'PRLV ASS VIE 0042', 'ASSU VIE', 'ASSUR. VIE', 'assurance_vie_2026.pdf', 'ASSURANCEVIE']) {
      expect(porteLaMarqueDUneAssuranceVie(t), t).toBe(true)
    }
  })
  it('ne la voit ni dans le nom d’un assureur, ni dans un mot qui la contient', () => {
    for (const t of ['AXA FRANCE VIE', 'GENERALI VIE', 'CLASSE VIE', 'ASSURANCE VIEILLESSE', 'ASSURANCE RC PRO', null, '']) {
      expect(porteLaMarqueDUneAssuranceVie(t), String(t)).toBe(false)
    }
  })
  it('écarte un contrat dont la prime peut se déduire : prévoyance, retraite, Madelin, PER, prêt, emprunt, crédit (ASSVIE-Q1)', () => {
    for (const t of ['ASSURANCE VIE PREVOYANCE', 'ASS VIE MADELIN', 'Assurance vie retraite', 'ASSURANCE VIE PER', 'ASS VIE PRET 123', 'Assurance-vie emprunteur', 'ASSURANCE VIE CREDIT']) {
      expect(porteLaMarqueDUneAssuranceVie(t), t).toBe(false)
    }
  })
})

describe('assurancesVieEnCharge', () => {
  it('nomme un mouvement affecté, une part ventilée et une pièce sous une catégorie de charge, triés par date', () => {
    expect(cherche({
      lignes: [
        mouvement({ id: 'b', date: '2026-05-01', libelle: 'PRLV DIVERS', libelle_brut: 'PRLV SEPA ASS VIE 0042' }),
        mouvement({ id: 'a', ventilee: true, categorie_id: null }),
      ],
      ventilations: [ventilation({ ligne_bancaire_id: 'a' }), ventilation({ id: 'v2', ligne_bancaire_id: 'a' })],
      pieces: [piece({})],
    })).toEqual([
      { sorte: 'mouvement', id: 'a', date: '2026-03-10', montant: 150, categorie: 'Assurances' },
      { sorte: 'piece', id: 'p', date: '2026-04-02', montant: 100, categorie: 'Assurances' },
      { sorte: 'mouvement', id: 'b', date: '2026-05-01', montant: 150, categorie: 'Assurances' },
    ])
  })

  it('une pièce sans marque se nomme quand le mouvement qui la paie porte la marque, ou quand son fichier la porte', () => {
    const muette = piece({ id: 'q', tiers: 'Predica', nom_fichier: 'doc.pdf' })
    expect(cherche({ pieces: [muette] })).toEqual([])
    expect(cherche({ pieces: [muette], lignes: [mouvement({ id: 'm', piece_id: 'q', categorie_id: null })] }).map((a) => a.id)).toEqual(['q'])
    expect(cherche({ pieces: [piece({ tiers: null, nom_fichier: 'avis-assurance-vie.pdf' })] }).map((a) => a.id)).toEqual(['p'])
  })

  it('ne nomme ni une recette, ni une pièce sans catégorie, ni un mouvement non rapproché, ignoré ou au compte de l’exploitant', () => {
    expect(cherche({
      lignes: [
        mouvement({ id: 'r', categorie_id: 'honoraires', montant: 50 }),
        mouvement({ id: 'n', statut: 'non_rapprochee' }),
        mouvement({ id: 'i', statut: 'ignoree' }),
        mouvement({ id: 'c', categorie_id: null, compte_bilan: '108000' }),
      ],
      pieces: [piece({ categorie_id: null }), piece({ id: 'r2', categorie_id: 'honoraires' }), piece({ id: 'x', categorie_id: 'inconnue' })],
    })).toEqual([])
  })

  it('ne nomme ni le nom d’un assureur, ni un contrat Madelin, ni la garantie d’un prêt', () => {
    expect(cherche({
      lignes: [
        mouvement({ id: 'x', libelle: 'PRLV SEPA AXA FRANCE VIE' }),
        mouvement({ id: 'y', libelle: 'PRLV ASSURANCE VIE MADELIN' }),
        mouvement({ id: 'z', libelle: 'PRLV ASS VIE PRET 0042' }),
      ],
      pieces: [piece({ tiers: 'Generali Vie' })],
    })).toEqual([])
  })

  it('se tait en engagement et dans un exercice validé', () => {
    const lignes = [mouvement({})]
    expect(cherche({ lignes, mode: 'engagement' })).toEqual([])
    expect(cherche({ lignes, pieces: [piece({})], frontiere: '2026-12-31' })).toEqual([])
  })
})

describe('les mots du point', () => {
  it('le libellé s’accorde ; la cible suit ce qui est nommé ; le détail ne dit ni libellé, ni tiers, ni fichier', () => {
    expect(accorderLeGroupe(1, LIBELLE_ASSURANCES_VIE_EN_CHARGE))
      .toBe('1 versement probable à une assurance-vie classé en charge — une prime d’assurance-vie n’est pas déductible')
    expect(accorderLeGroupe(2, LIBELLE_ASSURANCES_VIE_EN_CHARGE))
      .toBe('2 versements probables à une assurance-vie classés en charge — une prime d’assurance-vie n’est pas déductible')
    const versements = cherche({ lignes: [mouvement({})], pieces: [piece({ date_piece: null, montant_ttc: null })] })
    expect(cibleDesAssurancesVie(versements)).toBe('banque')
    expect(cibleDesAssurancesVie(versements.filter((a) => a.sorte === 'piece'))).toBe('pieces')
    const detail = detailDesAssurancesVieEnCharge(versements) ?? ''
    expect(detail).toContain('BOI-BNC-BASE-40-60-30, § 340')
    expect(detail).toContain('le mouvement du 10/03/2026')
    expect(detail).toContain('catégorie « Assurances »')
    expect(detail).toContain('la pièce sans date (montant non lu')
    expect(detail).not.toMatch(/PREDICA|Échéancier|scan\.pdf/)
    expect(detailDesAssurancesVieEnCharge([])).toBeUndefined()
  })

  it('le détail nomme les cinq premiers et compte le reste', () => {
    const lignes = Array.from({ length: 7 }, (_, i) => mouvement({ id: `m${i}`, date: `2026-03-1${i}` }))
    expect(detailDesAssurancesVieEnCharge(cherche({ lignes }))).toMatch(/; et 2 de plus\.$/)
  })
})

describe('Filet du 01/01/2027 — l’assurance-vie à confirmer (filet-attentions-charges#1)', () => {
  it('un mot écarté seul, sans la marque d’une assurance-vie, n’est pas « à confirmer »', () => {
    for (const t of ['PRLV CARPIMKO RETRAITE', 'FRAIS CREDIT AGRICOLE', 'ECHEANCE PRET 0042', 'PRLV MADELIN PREVOYANCE']) {
      expect(porteLaMarqueDUneAssuranceVieAConfirmer(t), t).toBe(false)
    }
    expect(porteLaMarqueDUneAssuranceVieAConfirmer('PRLV ASS VIE PRET 0042')).toBe(true)
  })
  it('ne nomme que le versement qui porte les deux marques', () => {
    expect(assurancesVieAConfirmer({
      mode: 'tresorerie', ventilations: [], categories: CATEGORIES, pieces: [], assujettiTva: false, frontiere: null,
      lignes: [mouvement({ id: 'r', libelle: 'PRLV CARPIMKO RETRAITE', montant: -310 }), mouvement({ id: 'z', libelle: 'PRLV ASS VIE PRET 0042', montant: -40 })],
    })).toEqual([{ sorte: 'mouvement', id: 'z', date: '2026-03-10', montant: 40, categorie: 'Assurances' }])
  })
})
