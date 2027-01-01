import { describe, expect, it } from 'vitest'
import type { MouvementBancaire } from './affectationBanque'
import type { PieceDeLAmende } from './amendesEnCharge'
import {
  cibleDesImpotsPersonnels, detailDesImpotsPersonnelsEnCharge, impotsPersonnelsEnCharge, IMPOTS_PERSONNELS_NOMMES,
  LIBELLE_IMPOTS_PERSONNELS_EN_CHARGE, porteLaMarqueDUnImpotPersonnel,
} from './impotsPersonnelsEnCharge'
import { accorderLeGroupe } from './pluriel'
import type { Categorie, VentilationBancaire } from './types'

// Les impôts personnels classés en charge (NOT-084, BOI-BNC-BASE-40-60-20, § 10) : le module nomme, il ne calcule rien de la 2035.

function mouvement(o: Partial<MouvementBancaire>): MouvementBancaire {
  return {
    id: 'm', date: '2026-03-15', libelle: 'PRLV SEPA DGFIP IMPOT PRELEVEMENT A LA SOURCE', libelle_brut: null, montant: -420, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: 'impots', taux_tva: null, prelevement_personnel: false, source_fichier: 'releve.csv',
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
    compte_bilan: null, declaration_tva_id: null, mode_reglement: null, ...o,
  }
}

function categorie(o: Partial<Categorie>): Categorie {
  return { id: 'impots', dossier_id: null, code: 'impots', libelle: 'Autres impôts', ordre: 1, compte_comptable: '637800', poste_2035: 'Autres impôts', ...o }
}

function piece(o: Partial<PieceDeLAmende>): PieceDeLAmende {
  return { id: 'p', date_piece: '2026-04-02', tiers: 'Avis d’impôt sur le revenu', nom_fichier: 'scan.pdf', categorie_id: 'impots', montant_ttc: 300, ...o }
}

function ventilation(o: Partial<VentilationBancaire>): VentilationBancaire {
  return { id: 'v', dossier_id: 'd', ligne_bancaire_id: 'm', categorie_id: 'impots', part_personnelle: false, montant: -200, taux_tva: null, created_at: '2026-03-16T10:00:00Z', ...o }
}

const CATEGORIES = [
  categorie({}),
  categorie({ id: 'honoraires', libelle: 'Honoraires', compte_comptable: '706000', poste_2035: 'Recettes' }),
  categorie({ id: 'salaires', libelle: 'Salaires', compte_comptable: '641000', poste_2035: 'Salaires nets et avantages en nature' }),
  categorie({ id: 'charges-salaires', libelle: 'Charges sur salaires', compte_comptable: '645000', poste_2035: 'Charges sociales sur salaires' }),
  // Le poste court « Salaires », que le rattachement range aussi en BB (ligne 9) et que la base admet (attentions-charges#1).
  categorie({ id: 'salaires-court', libelle: 'Secrétaire', compte_comptable: '641000', poste_2035: 'Salaires' }),
]

const cherche = (o: {
  lignes?: MouvementBancaire[]; pieces?: PieceDeLAmende[]; ventilations?: VentilationBancaire[]
  mode?: 'tresorerie' | 'engagement'; frontiere?: string | null
} = {}) => impotsPersonnelsEnCharge({
  mode: o.mode ?? 'tresorerie', lignes: o.lignes ?? [], ventilations: o.ventilations ?? [], categories: CATEGORIES,
  pieces: o.pieces ?? [], assujettiTva: false, frontiere: o.frontiere ?? null,
})

describe('porteLaMarqueDUnImpotPersonnel', () => {
  it('reconnaît l’impôt sur le revenu, son prélèvement à la source et la taxe d’habitation, sans casse ni accents', () => {
    for (const t of [
      'PRLV SEPA DGFIP IMPOT REVENU', 'Impôt sur le revenu 2025', 'IMPOTS SUR LES REVENUS', 'PRELEVEMENT A LA SOURCE',
      'Prélèvements à la source', 'TAXE D\'HABITATION', 'Taxe d’habitation 2026', 'TAXE HABITATION', 'avis_impot_sur_le_revenu.pdf',
    ]) {
      expect(porteLaMarqueDUnImpotPersonnel(t), t).toBe(true)
    }
  })
  it('ne la voit ni dans « DGFIP » seul, ni dans la CFE, la TVA, la taxe foncière ou un mot qui la contient', () => {
    for (const t of ['PRLV SEPA DGFIP', 'DGFIP CFE 2026', 'DGFIP TVA', 'TAXE FONCIERE', 'IMPOTS LOCAUX', 'REVENU', 'SOURCE', null, '']) {
      expect(porteLaMarqueDUnImpotPersonnel(t), String(t)).toBe(false)
    }
  })
  it('écarte l’impôt retenu sur la paie d’un salarié et reversé par l’employeur', () => {
    for (const t of ['DGFIP PRELEVEMENT A LA SOURCE SALAIRES', 'PAS DSN 03/2026 prélèvement à la source', 'Impôt sur le revenu retenu sur la paie']) {
      expect(porteLaMarqueDUnImpotPersonnel(t), t).toBe(false)
    }
  })
})

describe('impotsPersonnelsEnCharge', () => {
  it('nomme un mouvement affecté, une part ventilée et une pièce sous une catégorie de charge, triés par date', () => {
    expect(cherche({
      lignes: [
        mouvement({ id: 'b', date: '2026-05-15', libelle: 'PRLV DIVERS', libelle_brut: 'PRLV SEPA DGFIP IMPOT SUR LE REVENU' }),
        mouvement({ id: 'a', ventilee: true, categorie_id: null }),
      ],
      ventilations: [ventilation({ ligne_bancaire_id: 'a' }), ventilation({ id: 'v2', ligne_bancaire_id: 'a' })],
      pieces: [piece({})],
    })).toEqual([
      { sorte: 'mouvement', id: 'a', date: '2026-03-15', montant: 420, categorie: 'Autres impôts' },
      { sorte: 'piece', id: 'p', date: '2026-04-02', montant: 300, categorie: 'Autres impôts' },
      { sorte: 'mouvement', id: 'b', date: '2026-05-15', montant: 420, categorie: 'Autres impôts' },
    ])
  })

  it('une pièce sans marque se nomme quand le mouvement qui la paie porte la marque, ou quand son fichier la porte', () => {
    const muette = piece({ id: 'q', tiers: 'DGFIP', nom_fichier: 'doc.pdf' })
    expect(cherche({ pieces: [muette] })).toEqual([])
    expect(cherche({ pieces: [muette], lignes: [mouvement({ id: 'm', piece_id: 'q', categorie_id: null })] }).map((a) => a.id)).toEqual(['q'])
    expect(cherche({ pieces: [piece({ tiers: null, nom_fichier: 'taxe-d-habitation.pdf' })] }).map((a) => a.id)).toEqual(['p'])
  })

  it('ne nomme ni une recette, ni un mouvement non rapproché, ignoré ou au compte de l’exploitant, ni une pièce sans catégorie', () => {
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

  it('ne nomme rien de ce qui est classé sous les postes des salaires ou de leurs charges sociales (lignes 9 et 10)', () => {
    expect(cherche({
      lignes: [mouvement({ id: 's', categorie_id: 'salaires' }), mouvement({ id: 't', categorie_id: 'charges-salaires' })],
      pieces: [piece({ categorie_id: 'salaires' })],
    })).toEqual([])
  })

  // attentions-charges#1 (relecture du 01/01/2027) : le poste se jugeait à son libellé long exact ; « Salaires », la même case BB,
  // laissait nommer le reversement de l'impôt retenu sur la paie.
  it('n’écarte pas moins sous le poste court « Salaires » (la même case BB)', () => {
    expect(cherche({
      lignes: [mouvement({ id: 'sc', categorie_id: 'salaires-court', libelle: 'PRLV SEPA DGFIP PRELEVEMENT A LA SOURCE' })],
      pieces: [piece({ id: 'pc', categorie_id: 'salaires-court' })],
    })).toEqual([])
  })

  it('se tait en engagement et dans un exercice validé', () => {
    const lignes = [mouvement({})]
    expect(cherche({ lignes })).toHaveLength(1)
    expect(cherche({ lignes, mode: 'engagement' })).toEqual([])
    expect(cherche({ lignes, pieces: [piece({})], frontiere: '2026-12-31' })).toEqual([])
  })
})

describe('les mots du point', () => {
  it('le libellé s’accorde ; la cible suit ce qui est nommé ; le détail ne dit ni libellé, ni tiers, ni fichier', () => {
    expect(accorderLeGroupe(1, LIBELLE_IMPOTS_PERSONNELS_EN_CHARGE))
      .toBe('1 impôt personnel probable classé en charge — l’impôt sur le revenu n’est pas déductible')
    expect(accorderLeGroupe(2, LIBELLE_IMPOTS_PERSONNELS_EN_CHARGE))
      .toBe('2 impôts personnels probables classés en charge — l’impôt sur le revenu n’est pas déductible')
    const trouves = cherche({ lignes: [mouvement({})], pieces: [piece({})] })
    expect(cibleDesImpotsPersonnels(trouves)).toBe('banque')
    expect(cibleDesImpotsPersonnels(trouves.filter((t) => t.sorte === 'piece'))).toBe('pieces')
    const detail = detailDesImpotsPersonnelsEnCharge(trouves) ?? ''
    expect(detail).toContain('BOI-BNC-BASE-40-60-20, § 10')
    expect(detail).toContain('le mouvement du 15/03/2026')
    expect(detail).not.toMatch(/DGFIP|PRELEVEMENT A LA SOURCE|Avis d’impôt|scan\.pdf/)
    expect(detailDesImpotsPersonnelsEnCharge([])).toBeUndefined()
  })

  it('le détail nomme les premiers, puis compte le reste', () => {
    const lignes = Array.from({ length: IMPOTS_PERSONNELS_NOMMES + 2 }, (_, i) => mouvement({ id: `m${i}`, date: `2026-0${i + 1}-15` }))
    expect(detailDesImpotsPersonnelsEnCharge(cherche({ lignes }))).toContain('; et 2 de plus.')
  })
})
