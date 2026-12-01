import { describe, expect, it } from 'vitest'
import {
  categoriesCommunesDeLaSauvegarde, refusDesCategoriesCommunes, REMEDE_DES_CATEGORIES_COMMUNES,
} from './categoriesCommunesALaRestauration'

// REVUE-Q1 (A) : la restauration refuse de doubler une catégorie commune.
describe('refusDesCategoriesCommunes', () => {
  const achats = { id: 'c-prod-1', dossier_id: null, code: 'achats' }
  const honoraires = { id: 'c-prod-2', dossier_id: null, code: 'honoraires' }

  it('ne garde de la sauvegarde que les catégories communes', () => {
    const propre = { id: 'c-dossier', dossier_id: 'd1', code: 'achats' }
    expect(categoriesCommunesDeLaSauvegarde({ categories: [achats, propre] })).toEqual([achats])
    expect(categoriesCommunesDeLaSauvegarde({})).toEqual([])
  })

  it('ne refuse rien sans commune dans la sauvegarde, même sur une lecture ratée', () => {
    expect(refusDesCategoriesCommunes([], { lue: false, raison: 'x' })).toEqual([])
  })

  it('conserve une commune déjà là sous son identifiant, même renommée ou recodée depuis', () => {
    expect(refusDesCategoriesCommunes([achats], { lue: true, lignes: [{ ...achats, code: 'achats_bis' }] })).toEqual([])
  })

  it('laisse réinsérer une commune dont ni l’identifiant ni le code ne sont là', () => {
    expect(refusDesCategoriesCommunes([achats], { lue: true, lignes: [honoraires] })).toEqual([])
  })

  it('refuse et nomme chaque code déjà là sous un autre identifiant, une fois, avec le remède', () => {
    const lignes = [{ id: 'graine-1', dossier_id: null, code: 'achats' }, { id: 'graine-2', dossier_id: null, code: 'honoraires' }]
    const refus = refusDesCategoriesCommunes([achats, honoraires, { ...achats, id: 'c-prod-3' }], { lue: true, lignes })
    expect(refus).toHaveLength(1)
    expect(refus[0]).toContain('2 catégorie(s) commune(s)')
    expect(refus[0]).toContain('« achats », « honoraires »')
    expect(refus[0]).toContain(REMEDE_DES_CATEGORIES_COMMUNES)
  })

  it('ne compte pas le code d’une catégorie propre à un dossier', () => {
    expect(refusDesCategoriesCommunes([achats], { lue: true, lignes: [{ id: 'x', dossier_id: 'd1', code: 'achats' }] })).toEqual([])
  })

  it('refuse, en le disant, sur une lecture partielle ou refusée (le côté fermé)', () => {
    const refus = refusDesCategoriesCommunes([achats], { lue: false, raison: 'la base n’a pas répondu' })
    expect(refus).toHaveLength(1)
    expect(refus[0]).toMatch(/n'ont pas pu être lues en entier \(la base n’a pas répondu\)/)
  })
})
