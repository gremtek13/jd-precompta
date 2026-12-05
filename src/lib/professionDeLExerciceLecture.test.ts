import { describe, expect, it, vi } from 'vitest'

// La lecture de la profession du volet social, pour le code du praticien (NOT-061) : la ligne jugée sur la liste fermée.
const reponse = vi.hoisted(() => ({ valeur: { data: null as unknown, error: null as unknown } }))
vi.mock('./supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => reponse.valeur }) }) }) }),
  },
}))

const { lireLaProfessionDeLExercice, professionLue } = await import('./professionDeLExerciceLecture')

describe('la profession du volet social d’un exercice', () => {
  it('une profession connue, aucune ligne ou aucune profession : lue ; une valeur inconnue : illisible, jamais devinée', () => {
    expect(professionLue({ profession: 'medecin_secteur_2' })).toEqual({ etat: 'lue', profession: 'medecin_secteur_2' })
    expect(professionLue(null)).toEqual({ etat: 'lue', profession: null })
    expect(professionLue({ profession: null })).toEqual({ etat: 'lue', profession: null })
    expect(professionLue({ profession: 'medecin_secteur_3' }).etat).toBe('illisible')
    expect(professionLue({ profession: 'toString' }).etat).toBe('illisible')
    expect(professionLue({}).etat).toBe('illisible')
  })

  it('une erreur de la base se dit, sans rejeter', async () => {
    reponse.valeur = { data: null, error: { message: 'refus' } }
    expect((await lireLaProfessionDeLExercice('d', 2025)).etat).toBe('illisible')
    reponse.valeur = { data: { profession: 'medecin_secteur_1' }, error: null }
    expect(await lireLaProfessionDeLExercice('d', 2025)).toEqual({ etat: 'lue', profession: 'medecin_secteur_1' })
  })
})
