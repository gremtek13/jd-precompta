import { describe, expect, it } from 'vitest'
import { REFUS_DES_GARDES_DES_NATURES } from './franchiseParNature'
import type { CategorieDeLaListe } from './categoriesCouvertesVue'
import {
  caseDeLaLigne, confirmationDeLaCase, confirmationDuChoix, estUneRecette, gesteDuChoix, lignesDesNatures, natureDeLaLigne,
  naturesLues, naturesSansCategorie, refusDuChoix, REFUS_DEJA_UNE_NATURE, REFUS_HORS_DES_RECETTES, REFUS_MEME_NATURE,
  REFUS_SANS_LA_CASE, type NatureDeLaListe,
} from './naturesDeRecetteVue'

// LA CASE ET LES NATURES DE RECETTE, À L'ÉCRAN (TVA4-Q1 (A), TVA3-Q1 (A)) : la forme des lignes, les refus redits avant le clic
// (la garde, la contrainte d'unicité, les deux règles de l'écran), les lignes de la liste, les confirmations. Données FICTIVES.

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
    expect(natureDeLaLigne(n, 'd1')).toEqual(exoneree)
    expect(natureDeLaLigne({ ...n, nature: 'autre' }, 'd1')).toBeNull()
    expect(natureDeLaLigne({ ...n, dossier_id: 'd2' }, 'd1')).toBeNull()
    expect(natureDeLaLigne(null, 'd1')).toBeNull()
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
    expect(refusDuChoix('d1', ailleurs, null, 'exoneree', true, vides)).toBe(REFUS_DES_GARDES_DES_NATURES.categorieDUnAutreDossier)
    expect(refusDuChoix('d1', undefined, null, 'exoneree', true, vides)).toBe(REFUS_DES_GARDES_DES_NATURES.categorieDUnAutreDossier)
  })

  it('une commune et une catégorie du dossier se marquent ; une recette seulement ; « activité propre » avec la case seulement', () => {
    expect(refusDuChoix('d1', commune, null, 'exoneree', false, vides)).toBeNull()
    expect(refusDuChoix('d1', droits, null, 'activite_propre', true, vides)).toBeNull()
    expect(refusDuChoix('d1', droits, null, 'activite_propre', false, vides)).toBe(REFUS_SANS_LA_CASE)
    expect(refusDuChoix('d1', charge, null, 'exoneree', true, vides)).toBe(REFUS_HORS_DES_RECETTES)
  })

  it('la contrainte d’unicité, un choix qui ne change rien ; le retrait se refuse seulement par la garde', () => {
    expect(refusDuChoix('d1', commune, null, 'exoneree', true, new Set(['c0']))).toBe(REFUS_DEJA_UNE_NATURE)
    expect(refusDuChoix('d1', commune, 'exoneree', 'exoneree', true, new Set(['c0']))).toBe(REFUS_MEME_NATURE)
    expect(refusDuChoix('d1', charge, 'exoneree', '', false, new Set(['c2']))).toBeNull()
    expect(refusDuChoix('d1', commune, 'exoneree', 'activite_propre', false, new Set(['c0']))).toBe(REFUS_SANS_LA_CASE)
    expect(refusDuChoix('d1', commune, 'activite_propre', 'exoneree', false, new Set(['c0']))).toBeNull()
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
    const lignes = lignesDesNatures('d1', [commune, droits, charge], [exoneree, marquee], false)
    expect(lignes.map((l) => [l.categorie.id, l.nature?.nature ?? null, l.horsDesRecettes])).toEqual([
      ['c0', 'exoneree', false], ['c1', null, false], ['c2', 'exoneree', true],
    ])
    // Sans la case : « activité propre » refusée partout ; le choix en place n'a pas de refus.
    expect(lignes[0].refus).toEqual({ '': null, exoneree: null, activite_propre: REFUS_SANS_LA_CASE })
    expect(lignes[1].refus).toEqual({ '': null, exoneree: null, activite_propre: REFUS_SANS_LA_CASE })
    // Une charge marquée : sa nature se retire, elle ne se change pas.
    expect(lignes[2].refus).toEqual({ '': null, exoneree: null, activite_propre: REFUS_HORS_DES_RECETTES })
    // Avec la case : tout s'offre sur une recette.
    expect(lignesDesNatures('d1', [droits], [], true)[0].refus).toEqual({ '': null, exoneree: null, activite_propre: null })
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
