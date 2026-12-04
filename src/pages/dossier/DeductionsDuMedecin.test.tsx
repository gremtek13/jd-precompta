import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DeductionsDuMedecin from './DeductionsDuMedecin'
import { REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN } from '../../lib/deductionsDuMedecinEnBase'
import type { LectureDesDeductionsDuMedecin } from '../../lib/deductionsDuMedecinLecture'
import type { DeductionsDuMedecinEnBase } from '../../lib/deductionsDuMedecinVue'

// LES DÉDUCTIONS DU MÉDECIN CONVENTIONNÉ DANS L'ONGLET CLÔTURE (conception 67, § 9) : drapeau baissé, rien ne s'affiche ni ne se lit ;
// levé, « Chargement… » avant le retour, aucun geste sur une lecture ratée ni sur une année figée, la section tue hors d'un médecin
// et dite sur un code absent, le refus dit avant le clic, la confirmation qui nomme, un envoi pour deux clics dans le même `act`,
// jamais la date de l'option ni les traces envoyées, la version lue retenue par la modification et le retrait, DG et DH montrés.

const faux = vi.hoisted(() => ({
  lecture: null as LectureDesDeductionsDuMedecin | null,
  lectures: 0,
  validees: [] as number[],
  ecritures: [] as { geste: string; valeurs?: unknown; filtres: [string, unknown][] }[],
  retenir: [] as (() => void)[],
  reponse: { data: { id: 'm1' } as unknown, error: null as unknown },
}))

vi.mock('../../lib/deductionsDuMedecinLecture', () => ({
  lireLesDeductionsDuMedecin: () => { faux.lectures++; return faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {}) },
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
  faux.lecture = null; faux.lectures = 0; faux.validees = []; faux.ecritures = []; faux.retenir = []
  faux.reponse = { data: { id: 'm1' }, error: null }
  vi.restoreAllMocks()
})

const ligne: DeductionsDuMedecinEnBase = {
  id: 'm1', dossier_id: 'd1', annee: 2025, secteur: 'secteur_1', categorie: 'omnipraticien', option_2_pourcent: false,
  option_2_pourcent_saisie_le: '2025-01-02T09:00:00+00:00', honoraires_conventionnels_centimes: 8_000_000,
  depot_de_la_2035: 'deposee_dans_le_delai', modifiee_le: '2025-01-02T09:00:00+00:00',
}
const lues = (lignes: DeductionsDuMedecinEnBase[] = [], codeNaf: string | null = '86.21Z', formeJuridique: string | null = '1000'): LectureDesDeductionsDuMedecin =>
  ({ dossierId: 'd1', etat: 'lues', lignes, codeNaf, formeJuridique })
const monter = (prevues = true, annee = 2025) => render(<DeductionsDuMedecin dossierId="d1" annee={annee} prevues={prevues} />)
const champ = (nom: string) => screen.getByLabelText(nom, { exact: false }) as HTMLInputElement

describe('les déductions du médecin conventionné dans l’onglet Clôture', () => {
  it('drapeau baissé : rien ne s’affiche ni ne se lit', () => {
    faux.lecture = lues()
    const { container } = monter(false)
    expect(container.innerHTML).toBe('')
    expect(faux.lectures).toBe(0)
  })

  it('l’onglet passe le drapeau de la migration et l’année affichée', () => {
    const onglet = readFileSync(resolve(__dirname, 'ClotureTab.tsx'), 'utf8')
    expect(onglet).toContain('<DeductionsDuMedecin dossierId={dossierId} annee={annee} prevues={DEDUCTIONS_DU_MEDECIN_PREVUES} />')
  })

  it('levé : « Chargement… » avant le retour, aucun bouton', () => {
    monter()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('une lecture ratée : dite, aucun geste', async () => {
    faux.lecture = { dossierId: 'd1', etat: 'illisibles', motif: 'refus' }
    monter()
    await screen.findByText(/Les données des déductions du médecin conventionné/)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('hors d’un médecin : rien ; un code absent : dit ; une ligne déjà en base : offerte quel que soit le code', async () => {
    faux.lecture = lues([], '86.90E')
    const a = monter()
    await waitFor(() => expect(faux.lectures).toBe(1))
    await waitFor(() => expect(a.container.innerHTML).toBe(''))
    a.unmount()
    faux.lecture = lues([], null)
    const b = monter()
    expect(await screen.findByText(/Le code NAF du dossier n’est pas dit/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    b.unmount()
    faux.lecture = lues([ligne], '86.90E')
    monter()
    expect(await screen.findByRole('button', { name: 'Modifier' })).toBeTruthy()
  })

  it('DG et DH montrés en montant, DF jugé sans montant', async () => {
    faux.lecture = lues([ligne])
    monter()
    expect(await screen.findByText(/^DH : 3\s050,00\s€$/)).toBeTruthy()
    expect(screen.getByText(/^DG : 2\s400,00\s€$/)).toBeTruthy()
    expect(screen.getByText(/^DF : ne se pratique pas — le médecin n’a pas choisi/)).toBeTruthy()
  })

  it('une année figée le dit, n’offre ni formulaire ni geste', async () => {
    faux.lecture = lues([ligne])
    faux.validees = [2025]
    monter()
    expect(await screen.findByText(REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN.changeeFigee.replace('%', "L'exercice 2025 est validé"))).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByLabelText('Secteur conventionnel', { exact: false })).toBeNull()
  })

  it('dire : le refus avant le clic, la confirmation qui nomme, un envoi pour deux clics, ni date ni trace envoyées, la relecture', async () => {
    faux.lecture = lues()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter(true, 2026)
    const dire = await screen.findByRole('button', { name: 'Enregistrer les données' }) as HTMLButtonElement
    expect(dire.disabled).toBe(true)
    fireEvent.change(champ('Honoraires conventionnels'), { target: { value: '12,345' } })
    expect(screen.getByText(/deux décimales au plus/)).toBeTruthy()
    expect(dire.disabled).toBe(true)
    fireEvent.change(champ('Honoraires conventionnels'), { target: { value: '80 000' } })
    fireEvent.change(champ('Secteur conventionnel'), { target: { value: 'secteur_1' } })
    fireEvent.change(champ('Option des 2 %'), { target: { value: 'oui' } })
    expect(dire.disabled).toBe(false)
    act(() => { fireEvent.click(dire); fireEvent.click(dire) })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toContain('Dire les données des déductions du médecin de 2026')
    expect(confirmer.mock.calls[0][0]).toContain('La base date ce choix de l’option des 2 %')
    expect(faux.ecritures).toHaveLength(1)
    expect(faux.ecritures[0].valeurs).toEqual({
      dossier_id: 'd1', annee: 2026, secteur: 'secteur_1', categorie: null, option_2_pourcent: true,
      honoraires_conventionnels_centimes: 8_000_000, depot_de_la_2035: null,
    })
    const lecturesAvant = faux.lectures
    await act(async () => { faux.retenir.forEach((r) => r()) })
    await waitFor(() => expect(faux.lectures).toBe(lecturesAvant + 1))
    expect(await screen.findByRole('status')).toBeTruthy()
  })

  it('modifier retient la version lue, n’écrit que les cinq champs ; une ligne rendue nulle se dit', async () => {
    faux.lecture = lues([ligne])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }))
    const enregistrer = screen.getByRole('button', { name: 'Enregistrer les changements' }) as HTMLButtonElement
    expect(enregistrer.disabled).toBe(true)
    expect(screen.getByText('Rien n’a changé.')).toBeTruthy()
    fireEvent.change(champ('Dépôt de la 2035'), { target: { value: 'deposee_hors_delai' } })
    faux.reponse = { data: null, error: null }
    fireEvent.click(enregistrer)
    expect(faux.ecritures[0]).toMatchObject({ geste: 'update', filtres: [['id', 'm1'], ['modifiee_le', ligne.modifiee_le]] })
    expect(Object.keys(faux.ecritures[0].valeurs as object).sort()).toEqual(
      ['categorie', 'depot_de_la_2035', 'honoraires_conventionnels_centimes', 'option_2_pourcent', 'secteur'])
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect((await screen.findByRole('alert')).textContent).toContain('elles ont changé depuis, ou la base l’a refusé')
  })

  it('retirer : la confirmation qui nomme, la version retenue, un envoi pour deux clics, une ligne non rendue dite', async () => {
    faux.lecture = lues([ligne])
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const retirer = await screen.findByRole('button', { name: 'Retirer' })
    faux.reponse = { data: null, error: null }
    act(() => { fireEvent.click(retirer); fireEvent.click(retirer) })
    expect(confirmer.mock.calls[0][0]).toContain('Retirer les données des déductions du médecin de 2025')
    expect(faux.ecritures).toHaveLength(1)
    expect(faux.ecritures[0]).toMatchObject({ geste: 'delete', filtres: [['id', 'm1'], ['modifiee_le', ligne.modifiee_le]] })
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect((await screen.findByRole('alert')).textContent).toContain('déjà retirée')
  })
})
