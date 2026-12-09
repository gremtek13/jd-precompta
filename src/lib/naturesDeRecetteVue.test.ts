import { describe, expect, it } from 'vitest'
import { REFUS_DES_GARDES_DES_NATURES } from './franchiseParNature'
import {
  REFUS_TAXABLE_HORS_D_UN_EXONERE, REFUS_TAXABLE_PAS_EN_BASE, refusTaxableStatutIllisible, STATUT_SANS_OBJET,
  type StatutPourLaNatureTaxable,
} from './franchiseDesRecettesTaxables'
import type { CategorieDeLaListe } from './categoriesCouvertesVue'
import {
  caseDeLaLigne, choixDesNatures, confirmationDeLaCase, confirmationDuChoix, estUneRecette, gesteDuChoix, lignesDesNatures,
  natureDeLaLigne, naturesLues, naturesSansCategorie, phraseDeLaNatureTaxable, refusDuChoix, REFUS_DEJA_UNE_NATURE,
  REFUS_HORS_DES_RECETTES, REFUS_MEME_NATURE, REFUS_SANS_LA_CASE, type NatureDeLaListe,
} from './naturesDeRecetteVue'

// LA CASE ET LES NATURES DE RECETTE, À L'ÉCRAN (TVA4-Q1 (A), TVA3-Q1 (A)) : la forme des lignes, les refus redits avant le clic
// (la garde, la contrainte d'unicité, les deux règles de l'écran), les lignes de la liste, les confirmations. La nature « taxable »
// (TVACMP-Q1 (A), la préparée 43) : son drapeau baissé (`STATUT_SANS_OBJET`, `taxableAdmise` faux), les choix, les refus et les mots
// d'hier ; levé, offerte dans un dossier exonéré, refusée ailleurs avec sa raison, et dite. Données FICTIVES.

const commune: CategorieDeLaListe = { id: 'c0', dossier_id: null, libelle: 'Ventes / prestations', compte_comptable: '706000' }
const droits: CategorieDeLaListe = { id: 'c1', dossier_id: 'd1', libelle: 'Droits d’auteur', compte_comptable: '751000' }
const charge: CategorieDeLaListe = { id: 'c2', dossier_id: 'd1', libelle: 'Fournitures', compte_comptable: '606400' }
const ailleurs: CategorieDeLaListe = { id: 'c9', dossier_id: 'd2', libelle: 'Ventes de d2', compte_comptable: '706000' }
const exoneree: NatureDeLaListe = { id: 'n0', dossier_id: 'd1', categorie_id: 'c0', nature: 'exoneree', pose_le: '2026-12-08T09:00:00Z' }

describe('la forme des lignes', () => {
  it('la case et une nature du dossier se lisent ; une autre forme ou un autre dossier, non', () => {
    expect(caseDeLaLigne({ dossier_id: 'd1', pose_par: null, pose_le: 'x' }, 'd1')).toEqual({ dossier_id: 'd1', pose_par: null, pose_le: 'x' })
    expect(caseDeLaLigne({ dossier_id: 'd2', pose_par: null, pose_le: 'x' }, 'd1')).toBeNull()
    expect(caseDeLaLigne({ dossier_id: 'd1', pose_par: 3, pose_le: 'x' }, 'd1')).toBeNull()
    const n = { id: 'n0', dossier_id: 'd1', categorie_id: 'c0', nature: 'exoneree', pose_par: 'u', pose_le: exoneree.pose_le }
    expect(natureDeLaLigne(n, 'd1', false)).toEqual(exoneree)
    expect(natureDeLaLigne({ ...n, nature: 'autre' }, 'd1', false)).toBeNull()
    expect(natureDeLaLigne({ ...n, dossier_id: 'd2' }, 'd1', false)).toBeNull()
    expect(natureDeLaLigne(null, 'd1', false)).toBeNull()
    // « taxable » : une forme que la base n'écrit pas sans la migration (le drapeau baissé), qu'elle écrit avec.
    expect(natureDeLaLigne({ ...n, nature: 'taxable' }, 'd1', false)).toBeNull()
    expect(natureDeLaLigne({ ...n, nature: 'taxable' }, 'd1', true)).toEqual({ ...exoneree, nature: 'taxable' })
    expect(natureDeLaLigne({ ...n, nature: 'Taxable' }, 'd1', true)).toBeNull()
    expect(natureDeLaLigne(n, 'd1', true)).toEqual(exoneree)
  })

  it('le point reçoit la case et les natures, sans leur identifiant ni leur date', () => {
    expect(naturesLues('d1', null, [exoneree])).toEqual({
      etat: 'lues', dossierId: 'd1', seuilsPropres: false, natures: [{ dossier_id: 'd1', categorie_id: 'c0', nature: 'exoneree' }],
    })
    expect(naturesLues('d1', { dossier_id: 'd1', pose_par: null, pose_le: 'x' }, [])).toMatchObject({ etat: 'lues', seuilsPropres: true })
  })
})

describe('les refus redits avant le clic', () => {
  const vides = new Set<string>()
  it('la garde : une catégorie d’un autre dossier, ou inconnue, sous les mots de la base', () => {
    expect(refusDuChoix('d1', ailleurs, null, 'exoneree', true, vides, STATUT_SANS_OBJET)).toBe(REFUS_DES_GARDES_DES_NATURES.categorieDUnAutreDossier)
    expect(refusDuChoix('d1', undefined, null, 'exoneree', true, vides, STATUT_SANS_OBJET)).toBe(REFUS_DES_GARDES_DES_NATURES.categorieDUnAutreDossier)
  })

  it('une commune et une catégorie du dossier se marquent ; une recette seulement ; « activité propre » avec la case seulement', () => {
    expect(refusDuChoix('d1', commune, null, 'exoneree', false, vides, STATUT_SANS_OBJET)).toBeNull()
    expect(refusDuChoix('d1', droits, null, 'activite_propre', true, vides, STATUT_SANS_OBJET)).toBeNull()
    expect(refusDuChoix('d1', droits, null, 'activite_propre', false, vides, STATUT_SANS_OBJET)).toBe(REFUS_SANS_LA_CASE)
    expect(refusDuChoix('d1', charge, null, 'exoneree', true, vides, STATUT_SANS_OBJET)).toBe(REFUS_HORS_DES_RECETTES)
  })

  it('la contrainte d’unicité, un choix qui ne change rien ; le retrait se refuse seulement par la garde', () => {
    expect(refusDuChoix('d1', commune, null, 'exoneree', true, new Set(['c0']), STATUT_SANS_OBJET)).toBe(REFUS_DEJA_UNE_NATURE)
    expect(refusDuChoix('d1', commune, 'exoneree', 'exoneree', true, new Set(['c0']), STATUT_SANS_OBJET)).toBe(REFUS_MEME_NATURE)
    expect(refusDuChoix('d1', charge, 'exoneree', '', false, new Set(['c2']), STATUT_SANS_OBJET)).toBeNull()
    expect(refusDuChoix('d1', commune, 'exoneree', 'activite_propre', false, new Set(['c0']), STATUT_SANS_OBJET)).toBe(REFUS_SANS_LA_CASE)
    expect(refusDuChoix('d1', commune, 'activite_propre', 'exoneree', false, new Set(['c0']), STATUT_SANS_OBJET)).toBeNull()
  })

  it('le geste d’un choix', () => {
    expect(gesteDuChoix(null, 'exoneree')).toBe('poser')
    expect(gesteDuChoix('exoneree', 'activite_propre')).toBe('changer')
    expect(gesteDuChoix('exoneree', '')).toBe('retirer')
  })
})

describe('les lignes de la liste', () => {
  it('les recettes, communes comprises ; une charge sans nature écartée ; une charge marquée gardée, à retirer', () => {
    expect(estUneRecette(commune)).toBe(true)
    expect(estUneRecette(charge)).toBe(false)
    expect(estUneRecette({ ...charge, compte_comptable: null })).toBe(false)
    const marquee: NatureDeLaListe = { ...exoneree, id: 'n2', categorie_id: 'c2' }
    const lignes = lignesDesNatures('d1', [commune, droits, charge], [exoneree, marquee], false, STATUT_SANS_OBJET)
    expect(lignes.map((l) => [l.categorie.id, l.nature?.nature ?? null, l.horsDesRecettes])).toEqual([
      ['c0', 'exoneree', false], ['c1', null, false], ['c2', 'exoneree', true],
    ])
    // Sans la case : « activité propre » refusée partout ; le choix en place n'a pas de refus.
    expect(lignes[0].refus).toEqual({ '': null, exoneree: null, activite_propre: REFUS_SANS_LA_CASE })
    expect(lignes[1].refus).toEqual({ '': null, exoneree: null, activite_propre: REFUS_SANS_LA_CASE })
    // Une charge marquée : sa nature se retire, elle ne se change pas.
    expect(lignes[2].refus).toEqual({ '': null, exoneree: null, activite_propre: REFUS_HORS_DES_RECETTES })
    // Avec la case : tout s'offre sur une recette.
    expect(lignesDesNatures('d1', [droits], [], true, STATUT_SANS_OBJET)[0].refus).toEqual({ '': null, exoneree: null, activite_propre: null })
  })

  it('une nature dont la catégorie n’est pas lue se dit', () => {
    expect(naturesSansCategorie([droits], [exoneree])).toEqual([exoneree])
    expect(naturesSansCategorie([commune], [exoneree])).toEqual([])
  })
})

describe('les confirmations nomment ce qui change', () => {
  it('poser, changer, retirer : la catégorie, les natures, la portée', () => {
    expect(confirmationDuChoix(commune, null, 'exoneree')).toMatch(/^Dire « Ventes \/ prestations » \(706000\), catégorie commune de nature « exonérée »/)
    expect(confirmationDuChoix(commune, null, 'exoneree')).toContain('art. 293 D, I du CGI')
    expect(confirmationDuChoix(commune, null, 'exoneree')).toContain('pour ce dossier seul')
    expect(confirmationDuChoix(droits, 'exoneree', 'activite_propre')).toMatch(/de « exonérée » à « activité propre »/)
    expect(confirmationDuChoix(droits, 'exoneree', 'activite_propre')).toMatch(/50\s000/)
    expect(confirmationDuChoix(droits, 'exoneree', 'activite_propre')).toContain('à votre nom et à la date du jour')
    expect(confirmationDuChoix(droits, 'activite_propre', '')).toMatch(/^Retirer la nature « activité propre » de « Droits d’auteur »/)
  })

  it('la case : cocher et décocher se disent, au vouvoiement', () => {
    expect(confirmationDeLaCase(true)).toMatch(/^Cocher « profession à seuils propres »/)
    expect(confirmationDeLaCase(true)).toContain('Dites ensuite')
    expect(confirmationDeLaCase(false)).toMatch(/^Décocher « profession à seuils propres »/)
    expect(confirmationDeLaCase(false)).toContain('art. 293 B, I du CGI')
  })
})

// TVACMP-Q1 (A), la préparée 43 : le drapeau levé (le statut lu), « taxable » s'offre dans un dossier exonéré ; ailleurs, refusée
// avec sa raison ; un statut illisible la ferme. Le drapeau baissé (`STATUT_SANS_OBJET`), les choix d'hier, sans elle.
describe('la nature « taxable » d’un dossier exonéré', () => {
  const vides = new Set<string>()
  const exonere: StatutPourLaNatureTaxable = { etat: 'lu', statut: 'exonere' }
  const enFranchise: StatutPourLaNatureTaxable = { etat: 'lu', statut: 'franchise' }
  const illisible: StatutPourLaNatureTaxable = { etat: 'illisible', motif: 'refus' }

  it('les choix : ceux d’hier le drapeau baissé ; « taxable » en plus, levé', () => {
    expect(choixDesNatures(STATUT_SANS_OBJET)).toEqual(['', 'exoneree', 'activite_propre'])
    for (const s of [exonere, enFranchise, illisible]) expect(choixDesNatures(s)).toEqual(['', 'exoneree', 'activite_propre', 'taxable'])
  })

  it('offerte dans un dossier exonéré, sur une recette ; refusée ailleurs, sur une charge, statut illisible ou drapeau baissé', () => {
    expect(refusDuChoix('d1', droits, null, 'taxable', false, vides, exonere)).toBeNull()
    expect(refusDuChoix('d1', commune, 'exoneree', 'taxable', false, new Set(['c0']), exonere)).toBeNull()
    expect(refusDuChoix('d1', droits, null, 'taxable', false, vides, enFranchise)).toBe(REFUS_TAXABLE_HORS_D_UN_EXONERE)
    expect(refusDuChoix('d1', droits, null, 'taxable', false, vides, { etat: 'lu', statut: 'redevable' })).toBe(REFUS_TAXABLE_HORS_D_UN_EXONERE)
    expect(refusDuChoix('d1', droits, null, 'taxable', false, vides, { etat: 'lu', statut: null })).toBe(REFUS_TAXABLE_HORS_D_UN_EXONERE)
    expect(refusDuChoix('d1', droits, null, 'taxable', false, vides, illisible)).toBe(refusTaxableStatutIllisible('refus'))
    expect(refusDuChoix('d1', droits, null, 'taxable', false, vides, STATUT_SANS_OBJET)).toBe(REFUS_TAXABLE_PAS_EN_BASE)
    expect(refusDuChoix('d1', charge, null, 'taxable', false, vides, exonere)).toBe(REFUS_HORS_DES_RECETTES)
    // Une nature « taxable » se retire ou se change toujours, même hors d'un dossier exonéré.
    expect(refusDuChoix('d1', droits, 'taxable', '', false, new Set(['c1']), enFranchise)).toBeNull()
    expect(refusDuChoix('d1', droits, 'taxable', 'exoneree', false, new Set(['c1']), enFranchise)).toBeNull()
  })

  it('les lignes portent le refus de chaque choix offert, « taxable » compris', () => {
    expect(lignesDesNatures('d1', [droits], [], false, exonere)[0].refus)
      .toEqual({ '': null, exoneree: null, activite_propre: REFUS_SANS_LA_CASE, taxable: null })
    expect(lignesDesNatures('d1', [droits], [], false, enFranchise)[0].refus)
      .toEqual({ '': null, exoneree: null, activite_propre: REFUS_SANS_LA_CASE, taxable: REFUS_TAXABLE_HORS_D_UN_EXONERE })
    const taxable: NatureDeLaListe = { ...exoneree, id: 'n1', categorie_id: 'c1', nature: 'taxable' }
    expect(lignesDesNatures('d1', [droits], [taxable], false, enFranchise)[0].refus)
      .toEqual({ '': null, exoneree: null, activite_propre: REFUS_SANS_LA_CASE, taxable: null })
  })

  it('les confirmations : un dossier exonéré, les seuils des services, la source ; le retrait dit ce qu’il change', () => {
    const poser = confirmationDuChoix(droits, null, 'taxable')
    expect(poser).toMatch(/^Dire « Droits d’auteur » \(751000\) de nature « taxable » pour la franchise en base \?\nSi le dossier est exonéré de TVA, /)
    expect(poser).toMatch(/37\s500/)
    expect(poser).toMatch(/41\s250/)
    expect(poser).toContain('BOI-TVA-DECLA-40-10-10, § 230')
    expect(confirmationDuChoix(droits, 'exoneree', 'taxable')).toMatch(/de « exonérée » à « taxable » \?\nSi le dossier est exonéré de TVA, /)
    expect(confirmationDuChoix(droits, 'taxable', '')).toMatch(/^Retirer la nature « taxable » de « Droits d’auteur » \(751000\) \? Ses recettes ne se confronteront plus/)
    // Les autres natures gardent leurs mots d'hier.
    expect(confirmationDuChoix(commune, null, 'exoneree')).toContain('\nSi le dossier est en franchise, ')
  })

  it('la phrase de la liste : rien le drapeau baissé ; levé, la règle, et le refus hors d’un dossier exonéré', () => {
    expect(phraseDeLaNatureTaxable(STATUT_SANS_OBJET)).toBe('')
    expect(phraseDeLaNatureTaxable(exonere)).toMatch(/^ Pour un dossier exonéré de TVA : une catégorie « taxable »/)
    expect(phraseDeLaNatureTaxable(exonere)).not.toContain(REFUS_TAXABLE_HORS_D_UN_EXONERE)
    expect(phraseDeLaNatureTaxable(enFranchise)).toContain(REFUS_TAXABLE_HORS_D_UN_EXONERE)
    expect(phraseDeLaNatureTaxable(illisible)).toContain(refusTaxableStatutIllisible('refus'))
  })
})
