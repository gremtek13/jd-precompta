import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PartsProfessionnellesDesBiens from './PartsProfessionnellesDesBiens'
import { REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES as REFUS, type PartProfessionnelleEnBase } from '../../lib/partProfessionnelleDesBiens'
import type { LectureDeLaSectionDesParts } from '../../lib/partProfessionnelleDesBiensLecture'
import type { BienDuRegistre, VehiculeAuReelEnBase } from '../../lib/vehiculesAuReelVue'

// LA SECTION DES PARTS PROFESSIONNELLES SOUS LE REGISTRE (MIXTE3) : drapeau baissé, rien ne s'affiche ni ne se lit ; levé,
// « Chargement… » avant le retour, aucun geste sur une lecture ratée, une année figée ou un bien suivi comme véhicule ; ce que la part
// change à CC dit avant le clic, la confirmation qui nomme, un envoi pour deux clics dans le même `act`, la version lue retenue par la
// modification, le retrait qui lit la ligne retirée.

const faux = vi.hoisted(() => ({
  lecture: null as LectureDeLaSectionDesParts | null,
  lectures: 0,
  validees: [] as number[],
  ecritures: [] as { geste: string; valeurs?: unknown; filtres: [string, unknown][] }[],
  retenir: [] as (() => void)[],
  reponse: { data: { id: 'p1' } as unknown, error: null as unknown },
}))

vi.mock('../../lib/partProfessionnelleDesBiensLecture', () => ({
  lireLesPartsDeLaSection: () => { faux.lectures++; return faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {}) },
}))
vi.mock('../../context/ExercicesValidesContext', () => ({
  useExercicesValides: () => ({ anneesValidees: faux.validees, exercices: [], frontiere: null, relire: async () => {} }),
}))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => {
      const e: { geste: string; valeurs?: unknown; filtres: [string, unknown][] } = { geste: '', filtres: [] }
      const fin = () => new Promise((r) => { faux.retenir.push(() => r(faux.reponse)) })
      const q = {
        insert: (v: unknown) => { e.geste = 'insert'; e.valeurs = v; faux.ecritures.push(e); return fin() },
        update: (v: unknown) => { e.geste = 'update'; e.valeurs = v; faux.ecritures.push(e); return q },
        delete: () => { e.geste = 'delete'; faux.ecritures.push(e); return q },
        eq: (c: string, v: unknown) => { e.filtres.push([c, v]); return q },
        is: (c: string, v: unknown) => { e.filtres.push([c, v]); return q },
        select: () => q,
        maybeSingle: fin,
      }
      return q
    },
  },
}))

afterEach(() => {
  cleanup()
  faux.lecture = null; faux.lectures = 0; faux.validees = []; faux.ecritures = []; faux.retenir = []
  faux.reponse = { data: { id: 'p1' }, error: null }
  vi.restoreAllMocks()
})

const ordinateur: BienDuRegistre = { id: 'b1', libelle: 'Ordinateur', valeur: 3000, date_acquisition: '2025-01-01', date_mise_en_service: null,
  duree_annees: 3, cumul_repris: null, cumul_repris_au: null }
const part: PartProfessionnelleEnBase = {
  id: 'p1', dossier_id: 'd1', immobilisation_id: 'b1', annee: 2026, part_pro_numerateur: 2, part_pro_denominateur: 3,
  cree_par: 'u1', cree_le: '2026-02-01T10:00:00+00:00', modifiee_le: '2026-02-01T10:00:00+00:00',
}
const lues = (parts: PartProfessionnelleEnBase[] = [], vehiculesAuReel: VehiculeAuReelEnBase[] = []): LectureDeLaSectionDesParts =>
  ({ dossierId: 'd1', etat: 'lues', parts, biens: [ordinateur], sorties: new Map(), vehiculesAuReel })
const monter = (prevues = true, annee: number | null = 2026) => render(<PartsProfessionnellesDesBiens dossierId="d1" annee={annee} prevues={prevues} />)
const champ = (nom: string) => screen.getByLabelText(nom, { exact: false }) as HTMLInputElement

describe('la section des parts professionnelles des biens', () => {
  it('drapeau baissé : rien ne s’affiche ni ne se lit', () => {
    faux.lecture = lues()
    const { container } = monter(false)
    expect(container.textContent).toBe('')
    expect(faux.lectures).toBe(0)
  })

  it('levé : « Chargement… » avant le retour, puis le bien tout professionnel', async () => {
    const { rerender } = monter()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    faux.lecture = lues()
    rerender(<PartsProfessionnellesDesBiens dossierId="d1" annee={2026} prevues={false} />)
    rerender(<PartsProfessionnellesDesBiens dossierId="d1" annee={2026} prevues />)
    expect(await screen.findByText(/toute professionnelle \(aucune part dite\)/)).toBeTruthy()
  })

  it('une lecture ratée : le bandeau, aucun geste', async () => {
    faux.lecture = { dossierId: 'd1', etat: 'illisibles', motif: 'lecture incomplète' }
    monter()
    expect(await screen.findByText(/lecture incomplète/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('ce que la part change à CC se dit avant le clic, la confirmation nomme, deux clics n’envoient qu’une ligne', async () => {
    faux.lecture = lues()
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Dire une part professionnelle' }))
    fireEvent.change(champ('Forme de la part'), { target: { value: 'fraction' } })
    fireEvent.change(champ('Usage professionnel'), { target: { value: '2' } })
    fireEvent.change(champ('Usage total'), { target: { value: '3' } })
    expect(screen.getByText(/666,67\s€ restent déduits et 333,33\s€ s’ajoutent à la case CC/)).toBeTruthy()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const bouton = screen.getByRole('button', { name: 'Enregistrer la part' })
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toContain('Ordinateur en 2026 : 2 / 3')
    expect(faux.ecritures).toEqual([{ geste: 'insert', filtres: [], valeurs: {
      dossier_id: 'd1', immobilisation_id: 'b1', annee: 2026, part_pro_numerateur: 2, part_pro_denominateur: 3,
    } }])
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByRole('status')).toBeTruthy()
  })

  it('la modification retient la version lue ; le retrait lit la ligne retirée', async () => {
    faux.lecture = lues([part])
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }))
    fireEvent.change(champ('Usage professionnel'), { target: { value: '1' } })
    fireEvent.change(champ('Usage total'), { target: { value: '2' } })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les changements' }))
    expect(faux.ecritures[0]).toMatchObject({ geste: 'update', valeurs: { part_pro_numerateur: 1, part_pro_denominateur: 2 } })
    expect(faux.ecritures[0].filtres).toEqual([['id', 'p1'], ['modifiee_le', part.modifiee_le]])
    faux.reponse = { data: null, error: null }
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByText(/la ligne a changé depuis/)).toBeTruthy()
    faux.retenir = []
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }))
    expect(faux.ecritures[1]).toMatchObject({ geste: 'delete', filtres: [['id', 'p1'], ['modifiee_le', part.modifiee_le]] })
    await act(async () => { faux.retenir.forEach((r) => r()) })
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/n’est pas retirée/))
  })

  it('une année figée, et un bien suivi comme véhicule aux frais réels : aucun geste, le mot de la garde', async () => {
    faux.lecture = lues([part])
    faux.validees = [2026]
    monter()
    expect(await screen.findByText(REFUS.poseeFigee.replace('%', "L'exercice 2026 est validé"))).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    cleanup()
    faux.validees = []
    faux.lecture = lues([], [{
      id: 'v1', dossier_id: 'd1', annee: 2025, immobilisation_id: 'b1', libelle: null, genre: 'voiture_particuliere', norme_co2: 'wltp',
      co2: 130, premiere_mise_en_circulation: '2024-06-01', part_pro_numerateur: 70, part_pro_denominateur: 100,
      loyer_non_deductible: null, loyers_de_l_annee: null, location_debut: null, location_fin: null, modifiee_le: '2026-02-01T10:00:00+00:00',
    }])
    monter()
    expect(await screen.findByText(new RegExp(REFUS.bienAuReel.slice(0, 40)))).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('sous « Toutes » : choisir un exercice', () => {
    faux.lecture = lues()
    monter(true, null)
    expect(screen.getByText(/Choisissez un exercice/)).toBeTruthy()
  })
})
