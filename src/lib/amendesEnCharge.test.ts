import { describe, expect, it } from 'vitest'
import type { MouvementBancaire } from './affectationBanque'
import {
  amendesEnCharge, cibleDesAmendes, detailDesAmendesEnCharge, LIBELLE_AMENDES_EN_CHARGE, porteLaMarqueDUneAmende,
  type PieceDeLAmende,
} from './amendesEnCharge'
import { accorderLeGroupe } from './pluriel'
import type { Categorie, VentilationBancaire } from './types'

// Les amendes classées en charge (BNC-048) : le module nomme, il ne calcule rien de la 2035.

function mouvement(o: Partial<MouvementBancaire>): MouvementBancaire {
  return {
    id: 'm', date: '2026-03-10', libelle: 'PAIEMENT CB AMENDES.GOUV', libelle_brut: null, montant: -135, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: 'frais', taux_tva: null, prelevement_personnel: false, source_fichier: 'releve.csv',
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
    compte_bilan: null, declaration_tva_id: null, mode_reglement: null, ...o,
  }
}

function categorie(o: Partial<Categorie>): Categorie {
  return { id: 'frais', dossier_id: null, code: 'frais', libelle: 'Frais de véhicules', ordre: 1, compte_comptable: '625100', poste_2035: 'Frais de véhicules', ...o }
}

function piece(o: Partial<PieceDeLAmende>): PieceDeLAmende {
  return { id: 'p', date_piece: '2026-04-02', tiers: 'ANTAI', nom_fichier: 'scan.pdf', categorie_id: 'frais', montant_ttc: 90, ...o }
}

function ventilation(o: Partial<VentilationBancaire>): VentilationBancaire {
  return { id: 'v', dossier_id: 'd', ligne_bancaire_id: 'm', categorie_id: 'frais', part_personnelle: false, montant: -35, taux_tva: null, created_at: '2026-03-11T10:00:00Z', ...o }
}

const CATEGORIES = [categorie({}), categorie({ id: 'honoraires', libelle: 'Honoraires', compte_comptable: '706000', poste_2035: 'Recettes' })]

const cherche = (o: {
  lignes?: MouvementBancaire[]; pieces?: PieceDeLAmende[]; ventilations?: VentilationBancaire[]
  mode?: 'tresorerie' | 'engagement'; frontiere?: string | null
} = {}) => amendesEnCharge({
  mode: o.mode ?? 'tresorerie', lignes: o.lignes ?? [], ventilations: o.ventilations ?? [], categories: CATEGORIES,
  pieces: o.pieces ?? [], assujettiTva: false, frontiere: o.frontiere ?? null,
})

describe('porteLaMarqueDUneAmende', () => {
  it('reconnaît les mots entiers, sans casse ni accents, le forfait post-stationnement compris', () => {
    expect(porteLaMarqueDUneAmende('PAIEMENT CB AMENDES.GOUV')).toBe(true)
    expect(porteLaMarqueDUneAmende('Antai')).toBe(true)
    expect(porteLaMarqueDUneAmende('Avis de contravention')).toBe(true)
    expect(porteLaMarqueDUneAmende('AMENDE MAJORÉE')).toBe(true)
    // Un mot qui la contient ne la porte pas.
    expect(porteLaMarqueDUneAmende('AMENDEMENT STATUTS')).toBe(false)
    expect(porteLaMarqueDUneAmende('ANTAIX')).toBe(false)
    // Le forfait post-stationnement : compté comme une amende (MANQUE3-Q1 (B), décision du cabinet du 07/12/2026).
    expect(porteLaMarqueDUneAmende('ANTAI FPS 12345')).toBe(true)
    expect(porteLaMarqueDUneAmende('PAIEMENT FPS PARIS')).toBe(true)
    expect(porteLaMarqueDUneAmende('Forfait post-stationnement')).toBe(true)
    expect(porteLaMarqueDUneAmende('FORFAIT POST STATIONNEMENT')).toBe(true)
    expect(porteLaMarqueDUneAmende('FPSX')).toBe(false)
    expect(porteLaMarqueDUneAmende(null)).toBe(false)
    expect(porteLaMarqueDUneAmende('')).toBe(false)
  })
})

describe('amendesEnCharge', () => {
  it('nomme un mouvement affecté, une part ventilée et une pièce sous une catégorie de charge, triés par date', () => {
    expect(cherche({
      lignes: [
        mouvement({ id: 'b', date: '2026-05-01', libelle: 'PRLV DIVERS', libelle_brut: 'PRLV ANTAI 0042' }),
        mouvement({ id: 'a', ventilee: true, categorie_id: null }),
      ],
      ventilations: [ventilation({ ligne_bancaire_id: 'a' }), ventilation({ id: 'v2', ligne_bancaire_id: 'a', categorie_id: 'frais' })],
      pieces: [piece({})],
    })).toEqual([
      { sorte: 'mouvement', id: 'a', date: '2026-03-10', montant: 135, categorie: 'Frais de véhicules' },
      { sorte: 'piece', id: 'p', date: '2026-04-02', montant: 90, categorie: 'Frais de véhicules' },
      { sorte: 'mouvement', id: 'b', date: '2026-05-01', montant: 135, categorie: 'Frais de véhicules' },
    ])
  })

  it('une pièce sans marque se nomme quand le mouvement qui la paie porte la marque, ou quand son fichier la porte', () => {
    const muette = piece({ id: 'q', tiers: 'Trésor public', nom_fichier: 'doc.pdf' })
    expect(cherche({ pieces: [muette] })).toEqual([])
    expect(cherche({ pieces: [muette], lignes: [mouvement({ id: 'm', piece_id: 'q', categorie_id: null })] }).map((a) => a.id)).toEqual(['q'])
    expect(cherche({ pieces: [piece({ tiers: null, nom_fichier: 'contravention_mars.pdf' })] }).map((a) => a.id)).toEqual(['p'])
  })

  it('ne nomme ni une recette, ni une pièce sans catégorie, ni un mouvement non rapproché, ignoré ou sur un compte de bilan', () => {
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

  it('se tait en engagement et dans un exercice validé ; une pièce sans date reste nommée, en fin', () => {
    const lignes = [mouvement({})]
    expect(cherche({ lignes, mode: 'engagement' })).toEqual([])
    expect(cherche({ lignes, pieces: [piece({})], frontiere: '2026-12-31' })).toEqual([])
    expect(cherche({ lignes, pieces: [piece({ date_piece: null, montant_ttc: null })], frontiere: '2025-12-31' }).map((a) => [a.id, a.date])).toEqual([
      ['m', '2026-03-10'], ['p', null],
    ])
  })
})

describe('les mots du point', () => {
  it('le libellé s’accorde ; la cible suit ce qui est nommé ; le détail ne dit ni libellé, ni tiers, ni fichier', () => {
    expect(accorderLeGroupe(1, LIBELLE_AMENDES_EN_CHARGE)).toBe('1 amende probable classée en charge — une amende pénale n’est pas déductible')
    expect(accorderLeGroupe(2, LIBELLE_AMENDES_EN_CHARGE)).toBe('2 amendes probables classées en charge — une amende pénale n’est pas déductible')
    const amendes = cherche({ lignes: [mouvement({})], pieces: [piece({ date_piece: null, montant_ttc: null })] })
    expect(cibleDesAmendes(amendes)).toBe('banque')
    expect(cibleDesAmendes(amendes.filter((a) => a.sorte === 'piece'))).toBe('pieces')
    const detail = detailDesAmendesEnCharge(amendes) ?? ''
    expect(detail).toContain('BOI-BNC-BASE-40-10, § 100')
    expect(detail).toContain('le mouvement du 10/03/2026')
    expect(detail).toContain('catégorie « Frais de véhicules »')
    expect(detail).toContain('la pièce sans date (montant non lu')
    expect(detail).not.toMatch(/AMENDES\.GOUV|ANTAI|scan\.pdf/)
    expect(detailDesAmendesEnCharge([])).toBeUndefined()
  })

  it('le détail nomme les cinq premières et compte le reste', () => {
    const lignes = Array.from({ length: 7 }, (_, i) => mouvement({ id: `m${i}`, date: `2026-03-1${i}` }))
    expect(detailDesAmendesEnCharge(cherche({ lignes }))).toMatch(/; et 2 de plus\.$/)
  })
})

describe('Filet du 01/01/2027 — les charges marquées (filet-attentions-charges#2, #4)', () => {
  it('une pièce se nomme quand seul le libellé brut du mouvement qui la paie porte la marque (filet-attentions-charges#2)', () => {
    // Le mouvement n'est pas affecté (categorie_id nul) : seule la pièce, de 135 €, est nommée.
    expect(cherche({
      pieces: [piece({ id: 'q', tiers: 'Trésor public', nom_fichier: 'doc.pdf', montant_ttc: 135 })],
      lignes: [mouvement({ id: 'm', libelle: 'PRLV DIVERS', libelle_brut: 'PRLV ANTAI 0042', piece_id: 'q', categorie_id: null })],
    })).toEqual([{ sorte: 'piece', id: 'q', date: '2026-04-02', montant: 135, categorie: 'Frais de véhicules' }])
  })
  it('à date égale, l’identifiant départage, quel que soit l’ordre d’entrée (filet-attentions-charges#4)', () => {
    expect(cherche({
      lignes: [mouvement({ id: 'b', date: '2026-04-02' })],
      pieces: [piece({ id: 'a', date_piece: '2026-04-02' })],
    }).map((a) => a.id)).toEqual(['a', 'b'])
    expect(cherche({
      lignes: [mouvement({ id: 'n2', date: '2026-04-02' }), mouvement({ id: 'n1', date: '2026-04-02' })],
    }).map((a) => a.id)).toEqual(['n1', 'n2'])
  })
})
