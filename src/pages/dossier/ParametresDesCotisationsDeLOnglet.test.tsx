import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ParametresDesCotisationsDeLOnglet from './ParametresDesCotisationsDeLOnglet'
import type { LectureDesParametres } from '../../lib/parametresDesCotisations'
import type { LectureDeLaProfession } from '../../lib/professionDeLExerciceLecture'

// COT-DEBUT-Q1 (A) : la carte des paramètres des cotisations, montée dans l'onglet Cotisations par cet emballage — les deux
// lectures qu'elle reçoit au volet social de Clôture, la même carte, la même écriture, et la relecture après l'écriture. Données
// FICTIVES.
const faux = vi.hoisted(() => ({
  appels: [] as { nom: string; parametres: unknown }[],
  lectures: 0,
  lecture: null as unknown,
  profession: null as unknown,
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, parametres: unknown) => {
      faux.appels.push({ nom, parametres })
      return Promise.resolve({ data: 1, error: null })
    },
  },
}))
vi.mock('../../lib/parametresDesCotisationsLecture', () => ({
  lireLesParametresDesCotisations: (dossierId: string) => {
    faux.lectures += 1
    return Promise.resolve({ ...(faux.lecture as object), dossierId })
  },
}))
vi.mock('../../lib/professionDeLExerciceLecture', () => ({
  lireLaProfessionDeLExercice: () => Promise.resolve(faux.profession),
}))
vi.mock('../../lib/parametresDesCotisations', async (original) => ({
  ...(await original<typeof import('../../lib/parametresDesCotisations')>()),
  PARAMETRES_DES_COTISATIONS_EXPORTES: true,
}))

const lus = (debutActivite: string | null): LectureDesParametres => ({ dossierId: 'd', etat: 'lus', debutActivite, parExercice: new Map() })
const lue = (profession: 'chirurgien_dentiste' | null): LectureDeLaProfession => ({ etat: 'lue', profession })

beforeEach(() => {
  faux.appels = []
  faux.lectures = 0
  faux.lecture = lus(null)
  faux.profession = lue(null)
})

describe('ParametresDesCotisationsDeLOnglet', () => {
  it('monte la carte sans 2035, et l’enregistrement passe par la fonction de la base, puis relit', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<ParametresDesCotisationsDeLOnglet dossierId="d" annee={2026} exerciceValide={false} />)
    const debut = await screen.findByLabelText('Début d’activité')
    fireEvent.change(debut, { target: { value: '2026-02-01' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les paramètres' })) })
    expect(faux.appels.map((a) => a.nom)).toEqual(['enregistrer_parametres_des_cotisations'])
    expect(faux.lectures).toBe(2)
    expect(await screen.findByText('Enregistré.')).toBeTruthy()
  })

  it('la profession de l’exercice décide des cases d’un dentiste, comme au volet social', async () => {
    faux.profession = lue('chirurgien_dentiste')
    render(<ParametresDesCotisationsDeLOnglet dossierId="d" annee={2026} exerciceValide={false} />)
    expect(await screen.findByLabelText('Taux dentiste 2026 (relevé SNIR)')).toBeTruthy()
  })

  it('une profession illisible se dit, et la carte reste offerte pour le début d’activité', async () => {
    faux.profession = { etat: 'illisible', motif: 'refusé' }
    render(<ParametresDesCotisationsDeLOnglet dossierId="d" annee={2026} exerciceValide={false} />)
    expect(await screen.findByText(/La profession de 2026 n’a pas été lue \(refusé\)/)).toBeTruthy()
    expect(screen.getByLabelText('Début d’activité')).toBeTruthy()
  })

  it('des paramètres lus en partie n’offrent aucun formulaire', async () => {
    faux.lecture = { dossierId: 'd', etat: 'incomplets', motif: 'lecture partielle' }
    render(<ParametresDesCotisationsDeLOnglet dossierId="d" annee={2026} exerciceValide={false} />)
    expect(await screen.findByText(/n’ont pas été lus en entier \(lecture partielle\)/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Enregistrer les paramètres' })).toBeNull()
  })
})
