import { describe, expect, it, vi } from 'vitest'
import { lireLesSituationsDuCabinet } from './situationsPublieesLecture'

// situations-publiees#3 : la lecture du cabinet rend la première année tenue du dossier, pour que la comparaison ne se joigne pas
// d'un exercice que l'application n'a pas tenu ; une lecture ratée se lit « non dite » (nulle), sans rien retenir du reste.
const faux = vi.hoisted(() => ({ dossier: { data: null as unknown, error: null as unknown } }))

vi.mock('./supabase', () => {
  const liste = () => {
    const chaine = {
      select: () => chaine, eq: () => chaine, order: () => chaine,
      range: () => Promise.resolve({ data: [], error: null, count: 0 }),
    }
    return chaine
  }
  return {
    supabase: {
      from: (table: string) => (table === 'dossiers'
        ? { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve(faux.dossier) }) }) }
        : liste()),
    },
  }
})

describe('la lecture des situations du cabinet et la première année tenue', () => {
  it('rend la première année tenue lue du dossier', async () => {
    faux.dossier = { data: { premiere_annee_tenue: 2025 }, error: null }
    const lecture = await lireLesSituationsDuCabinet('d1')
    expect(lecture.premiereAnneeTenue).toBe(2025)
    expect(lecture.situations.complete).toBe(true)
  })

  it('une lecture du dossier refusée : nulle, et le reste lu comme hier', async () => {
    faux.dossier = { data: null, error: { message: 'refus fictif' } }
    const lecture = await lireLesSituationsDuCabinet('d1')
    expect(lecture.premiereAnneeTenue).toBeNull()
    expect(lecture.situations.complete).toBe(true)
    expect(lecture.anneesValidees.complete).toBe(true)
  })
})
