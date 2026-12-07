import { describe, expect, it } from 'vitest'
import { REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES } from './categoriesCouvertesEnBase'
import {
  attentionDuRenoncement, categorieDeLaLigne, confirmationDeLaPoseDeLaMarque, confirmationDuRetraitDeLaMarque, depenseDeLaPiece,
  depenseDuMouvement, estUneDepense, lignesDeLaListe, marqueDeLaLigne, marquesSansCategorie,
  type CategorieDeLaListe, type DepenseClassee, type MarqueLue,
} from './categoriesCouvertesVue'

// LA MARQUE « COUVERT PAR LES 2 % » À L'ÉCRAN (MEDS3) : les formes lues, la liste (posable, retirable, commune sous le refus de la
// garde), les confirmations qui nomment, et l'attention du renoncement (§ 130), dite seulement l'option choisie.

const cat = (c: Partial<CategorieDeLaListe> = {}): CategorieDeLaListe => ({
  id: 'c1', dossier_id: 'd1', libelle: 'Réceptions', compte_comptable: '625700', ...c,
})
const marque = (m: Partial<MarqueLue> = {}): MarqueLue => ({ id: 'k1', dossier_id: 'd1', categorie_id: 'c1', ...m })

describe('les formes lues', () => {
  it('une catégorie du dossier ou commune ; une marque du dossier', () => {
    expect(categorieDeLaLigne({ id: 'c1', dossier_id: null, libelle: 'X', compte_comptable: null, ordre: 1 }, 'd1'))
      .toEqual({ id: 'c1', dossier_id: null, libelle: 'X', compte_comptable: null })
    expect(categorieDeLaLigne({ id: 'c1', dossier_id: 'd2', libelle: 'X', compte_comptable: null }, 'd1')).toBeNull()
    expect(categorieDeLaLigne({ id: 'c1', dossier_id: 'd1', libelle: 3, compte_comptable: null }, 'd1')).toBeNull()
    expect(marqueDeLaLigne({ id: 'k1', dossier_id: 'd1', categorie_id: 'c1' }, 'd1')).toEqual(marque())
    expect(marqueDeLaLigne({ id: 'k1', dossier_id: 'd2', categorie_id: 'c1' }, 'd1')).toBeNull()
  })

  it('une dépense classée : une pièce hors des ventes, un débit ; le reste nul ; une autre forme indéfinie', () => {
    expect(depenseDeLaPiece({ id: 'p1', categorie_id: 'c1', date_piece: '2026-03-01', type_piece: 'achat' })).toEqual({ origine: 'piece', categorie_id: 'c1' })
    expect(depenseDeLaPiece({ id: 'p1', categorie_id: 'c1', type_piece: 'vente' })).toBeNull()
    expect(depenseDeLaPiece({ id: 'p1', categorie_id: null, type_piece: 'achat' })).toBeNull()
    expect(depenseDeLaPiece({ id: 'p1', categorie_id: 'c1' })).toBeUndefined()
    expect(depenseDuMouvement({ id: 'l1', categorie_id: 'c1', montant: -12.5 })).toEqual({ origine: 'mouvement', categorie_id: 'c1' })
    expect(depenseDuMouvement({ id: 'l1', categorie_id: 'c1', montant: 12.5 })).toBeNull()
    expect(depenseDuMouvement({ id: 'l1', categorie_id: 'c1', montant: '-1' })).toBeUndefined()
  })
})

describe('la liste', () => {
  it('une dépense posable, une marquée retirable, une commune sous le refus de la garde, une recette absente', () => {
    const categories = [
      cat(), cat({ id: 'c2', libelle: 'Cadeaux', compte_comptable: '623400' }),
      cat({ id: 'c3', dossier_id: null, libelle: 'Frais de réception (commune)', compte_comptable: '625700' }),
      cat({ id: 'c4', libelle: 'Honoraires', compte_comptable: '706000' }),
      cat({ id: 'c5', libelle: 'Sans compte', compte_comptable: null }),
    ]
    const lignes = lignesDeLaListe('d1', categories, [marque({ categorie_id: 'c2', id: 'k2' })])
    expect(lignes.map((l) => [l.categorie.id, l.geste])).toEqual([['c1', 'poser'], ['c2', 'retirer'], ['c3', null]])
    expect(lignes[2]).toMatchObject({ refus: REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES.categorieHorsDuDossier })
  })

  it('une marque posée sur une catégorie qui n’est plus une dépense reste retirable', () => {
    const lignes = lignesDeLaListe('d1', [cat({ compte_comptable: '706000' })], [marque()])
    expect(lignes).toEqual([{ categorie: cat({ compte_comptable: '706000' }), marque: marque(), geste: 'retirer' }])
    expect(estUneDepense(cat({ compte_comptable: ' 6' }))).toBe(true)
    expect(estUneDepense(cat({ compte_comptable: '512000' }))).toBe(false)
  })

  it('une marque dont la catégorie n’est pas lue se voit', () => {
    expect(marquesSansCategorie([cat()], [marque(), marque({ id: 'k9', categorie_id: 'c9' })])).toEqual([marque({ id: 'k9', categorie_id: 'c9' })])
  })

  it('les confirmations nomment la catégorie', () => {
    expect(confirmationDeLaPoseDeLaMarque(cat())).toContain('Marquer « Réceptions » couvert par les 2 %')
    expect(confirmationDeLaPoseDeLaMarque(cat())).toContain('§ 130')
    expect(confirmationDuRetraitDeLaMarque(cat())).toContain('Retirer la marque « couvert par les 2 % » de « Réceptions »')
  })
})

describe('l’attention du renoncement', () => {
  const dep = (origine: DepenseClassee['origine'], categorie_id = 'c1'): DepenseClassee => ({ origine, categorie_id })

  it('muette sans option choisie, sans marque ou sans dépense marquée', () => {
    expect(attentionDuRenoncement(2026, null, [marque()], [dep('piece')])).toBeNull()
    expect(attentionDuRenoncement(2026, false, [marque()], [dep('piece')])).toBeNull()
    expect(attentionDuRenoncement(2026, true, [], [dep('piece')])).toBeNull()
    expect(attentionDuRenoncement(2026, true, [marque()], [dep('piece', 'c2')])).toBeNull()
  })

  it('l’option choisie et des dépenses marquées : comptées, accordées, le § 130 cité', () => {
    expect(attentionDuRenoncement(2026, true, [marque()], [dep('piece')])).toBe(
      'L’option des 2 % est choisie pour 2026, et 1 pièce de dépense de 2026 est classée sous une catégorie marquée « couvert par '
      + 'les 2 % » : l’inscription de ces frais en charges vaut renoncement à l’option (BOI-BNC-SECT-40, § 130), et les deux '
      + 'feraient double emploi. Reclassez-les au compte de l’exploitant, ou renoncez à l’option.')
    expect(attentionDuRenoncement(2026, true, [marque()], [dep('piece'), dep('piece')])).toContain('2 pièces de dépense de 2026 sont classées sous')
    expect(attentionDuRenoncement(2026, true, [marque()], [dep('piece'), dep('mouvement'), dep('mouvement'), dep('piece', 'c2')]))
      .toContain('1 pièce de dépense et 2 débits du relevé de 2026 sont classés sous')
  })
})
