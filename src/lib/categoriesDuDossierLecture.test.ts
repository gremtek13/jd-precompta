import { beforeEach, describe, expect, it, vi } from 'vitest'
import { modifierLaCategorie, supprimerLaCategorie } from './categoriesDuDossierLecture'
import type { Categorie } from './types'

// La réponse d'une écriture sur `categories`, rendue par la fin de la chaîne (`select('id').maybeSingle()`). Les filtres ne se jugent
// pas ici : le test de la carte et la base les jugent ; celui-ci tient ce que le module DIT d'une écriture dont la réponse se perd.
const faux = vi.hoisted(() => ({
  reponse: { data: null, error: null } as { data: unknown; error: unknown },
  leve: null as unknown,
}))
vi.mock('./supabase', () => {
  const chaine: Record<string, unknown> = {}
  for (const m of ['update', 'delete', 'eq', 'is', 'select']) chaine[m] = () => chaine
  chaine.maybeSingle = () => (faux.leve ? Promise.reject(faux.leve) : Promise.resolve(faux.reponse))
  return { supabase: { from: () => chaine } }
})

const lue: Categorie = {
  id: 'p1', dossier_id: 'd1', code: 'dossier_606300', libelle: 'Petit matériel', ordre: 0, compte_comptable: '606300', poste_2035: 'Achats',
}
const CHAMPS = { libelle: 'Petit matériel 2', compte_comptable: '606300', poste_2035: 'Achats' }

beforeEach(() => {
  faux.reponse = { data: null, error: null }
  faux.leve = null
})

// Relecture adverse du 13/12/2026 : une modification ou une suppression partie sans réponse disait la phrase impersonnelle de
// `messageErreur` (« une lecture se refait simplement, mais un enregistrement a peut-être abouti »), qui ne dit ni quel geste ni quoi
// relire — comme `creerLesCategories`, elles disent ce qui est peut-être fait et ce qu'on relit.
describe('modifier et supprimer une catégorie : une réponse perdue', () => {
  const COUPEE = (peutEtre: string) => `La connexion à internet s’est coupée avant la réponse : ${peutEtre}. `
    + 'Relisez les catégories une fois le réseau revenu, avant de recommencer.'

  it('une modification dont la réponse se perd dit « peut-être modifiée » et nomme ce qu’on relit', async () => {
    faux.reponse = { data: null, error: { message: 'TypeError: Load failed' } }
    expect(await modifierLaCategorie('d1', lue, CHAMPS)).toEqual({ ok: false, refus: COUPEE('la catégorie est peut-être modifiée') })
  })

  it('une modification dont la requête lève la coupure dit la même phrase', async () => {
    faux.leve = new TypeError('Failed to fetch')
    expect(await modifierLaCategorie('d1', lue, CHAMPS)).toEqual({ ok: false, refus: COUPEE('la catégorie est peut-être modifiée') })
  })

  it('une suppression dont la réponse se perd dit « peut-être supprimée » et nomme ce qu’on relit', async () => {
    faux.reponse = { data: null, error: { message: 'TypeError: Load failed' } }
    expect(await supprimerLaCategorie('d1', 'p1')).toEqual({ ok: false, refus: COUPEE('la catégorie est peut-être supprimée') })
  })

  it('une suppression dont la requête lève la coupure dit la même phrase', async () => {
    faux.leve = new TypeError('Load failed')
    expect(await supprimerLaCategorie('d1', 'p1')).toEqual({ ok: false, refus: COUPEE('la catégorie est peut-être supprimée') })
  })

  it('un refus rendu par la base garde sa phrase d’avant', async () => {
    faux.reponse = { data: null, error: { message: 'permission denied' } }
    const modif = await modifierLaCategorie('d1', lue, CHAMPS)
    const suppr = await supprimerLaCategorie('d1', 'p1')
    for (const issue of [modif, suppr]) {
      expect(issue.ok).toBe(false)
      expect('refus' in issue && issue.refus).not.toMatch(/s’est coupée/)
    }
  })

  it('une ligne non rendue garde sa phrase d’avant', async () => {
    expect(await modifierLaCategorie('d1', lue, CHAMPS)).toEqual({
      ok: false, refus: 'Rien n’a été enregistré : la catégorie a changé depuis sa lecture, ou la base ne l’a pas modifiée. Relisez.',
    })
    expect(await supprimerLaCategorie('d1', 'p1')).toEqual({ ok: false, refus: 'Rien n’a été supprimé : la base n’a rendu aucune catégorie.' })
  })
})
