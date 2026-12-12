import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DeductionsDuMedecin from './DeductionsDuMedecin'
import { REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN } from '../../lib/deductionsDuMedecinEnBase'
import type { LectureDesDeductionsDuMedecin, VoletSocialDesDeductions } from '../../lib/deductionsDuMedecinLecture'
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
  couvertesPrevues: false,
  lecturesDesCouvertes: 0,
}))

// Le drapeau de la marque « couvert par les 2 % », forcé dans ses deux états par un accesseur ; sa lecture comptée, jamais revenue.
vi.mock('../../lib/categoriesCouvertesEnBase', async (original) => {
  const reel = await original<typeof import('../../lib/categoriesCouvertesEnBase')>()
  return { ...reel, get CATEGORIES_COUVERTES_PREVUES() { return faux.couvertesPrevues } }
})
vi.mock('../../lib/categoriesCouvertesLecture', () => ({
  lireLesCategoriesCouvertes: () => { faux.lecturesDesCouvertes++; return new Promise(() => {}) },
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
  faux.couvertesPrevues = false; faux.lecturesDesCouvertes = 0
  vi.restoreAllMocks()
})

const ligne: DeductionsDuMedecinEnBase = {
  id: 'm1', dossier_id: 'd1', annee: 2025, secteur: 'secteur_1', categorie: 'omnipraticien', option_2_pourcent: false,
  option_2_pourcent_saisie_le: '2025-01-02T09:00:00+00:00', honoraires_conventionnels_centimes: 8_000_000,
  depot_de_la_2035: 'deposee_dans_le_delai', modifiee_le: '2025-01-02T09:00:00+00:00',
}
const lues = (
  lignes: DeductionsDuMedecinEnBase[] = [], codeNaf: string | null = '86.21Z', formeJuridique: string | null = '1000',
  voletSocial: VoletSocialDesDeductions = { etat: 'lu', annees: [] },
): LectureDesDeductionsDuMedecin => ({ dossierId: 'd1', etat: 'lues', lignes, codeNaf, formeJuridique, voletSocial })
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
    // « Annuler » abandonne la modification, et le refus qui la concernait avec elle (relecture adverse de la Clôture, 12/12/2026).
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('alert')).toBeNull()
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
  // Relecture adverse de la Clôture (12/12/2026) : la réponse perdue disait « Les données ne sont pas retirées : … un enregistrement a
  // peut-être abouti » — un échec affirmé que la phrase de la coupure contredisait.
  it('retirer parti sans réponse : « peut-être retirées », jamais « ne sont pas retirées », et la section se relit', async () => {
    faux.lecture = lues([ligne])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const retirer = await screen.findByRole('button', { name: 'Retirer' })
    const avant = faux.lectures
    faux.reponse = { data: null, error: { message: 'TypeError: Load failed' } }
    fireEvent.click(retirer)
    await act(async () => { faux.retenir.forEach((r) => r()) })
    const alerte = await screen.findByRole('alert')
    expect(alerte.textContent).toMatch(/les données sont peut-être retirées\. Relisez les déductions du médecin une fois le réseau revenu/)
    expect(alerte.textContent).not.toMatch(/ne sont pas retirées|Load failed/)
    expect(faux.lectures).toBe(avant + 1)
  })
  it('le volet social de l’année propose le secteur et les honoraires : « Reprendre du volet social » remplit, n’écrit rien', async () => {
    faux.lecture = lues([], '86.21Z', '1000', { etat: 'lu', annees: [
      { annee: 2026, profession: 'medecin_secteur_1', honorairesConventionnesCentimes: 8_500_000, depassementsCentimes: 500_000 },
    ] })
    monter(true, 2026)
    expect(await screen.findByText(/Le volet social de 2026 propose : secteur I, 80\s000,00\s€ d’honoraires conventionnels/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre du volet social' }))
    expect(champ('Secteur conventionnel').value).toBe('secteur_1')
    expect(champ('Honoraires conventionnels').value).toBe('80000,00')
    expect(faux.ecritures).toEqual([])
    expect((screen.getByRole('button', { name: 'Enregistrer les données' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('sans volet social, d’une autre profession ou illisible : dit, aucun bouton de reprise', async () => {
    faux.lecture = lues([], '86.21Z', '1000', { etat: 'lu', annees: [] })
    const a = monter(true, 2026)
    expect(await screen.findByText('Le volet social de 2026 n’est pas saisi (onglet Cotisations) : rien n’en est proposé.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reprendre du volet social' })).toBeNull()
    a.unmount()
    faux.lecture = lues([], '86.21Z', '1000', { etat: 'lu', annees: [
      { annee: 2026, profession: 'auxiliaire_medical', honorairesConventionnesCentimes: 100, depassementsCentimes: 0 },
    ] })
    const b = monter(true, 2026)
    expect(await screen.findByText(/ne dit pas un médecin conventionné de secteur 1 ou 2/)).toBeTruthy()
    b.unmount()
    faux.lecture = lues([], '86.21Z', '1000', { etat: 'illisible', motif: 'refus' })
    monter(true, 2026)
    expect(await screen.findByText('Le volet social n’est pas lu en entier (refus) : rien n’en est proposé.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reprendre du volet social' })).toBeNull()
  })

  it('une valeur gardée qui s’écarte du volet social se dit en attention, sans rien refuser', async () => {
    faux.lecture = lues([ligne], '86.21Z', '1000', { etat: 'lu', annees: [
      { annee: 2025, profession: 'medecin_secteur_2', honorairesConventionnesCentimes: 9_000_000, depassementsCentimes: 0 },
    ] })
    monter()
    expect(await screen.findByText(/Attention : le secteur gardé n’est pas celui du volet social de 2025 \(secteur II\)\./)).toBeTruthy()
    expect(screen.getByText(/Attention : les honoraires conventionnels gardés \(80\s000,00\s€\) ne sont pas ceux du volet social de 2025/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Modifier' })).toBeTruthy()
  })

  it('la marque « couvert par les 2 % » : drapeau baissé, ni montée ni lue ; levé, montée et lue', async () => {
    faux.lecture = lues([ligne])
    const a = monter()
    await screen.findByRole('button', { name: 'Modifier' })
    expect(faux.lecturesDesCouvertes).toBe(0)
    a.unmount()
    faux.couvertesPrevues = true
    monter()
    await screen.findByRole('button', { name: 'Modifier' })
    await waitFor(() => expect(faux.lecturesDesCouvertes).toBe(1))
    expect(screen.getAllByText('Chargement…').length).toBeGreaterThan(0)
  })
})
