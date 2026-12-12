import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SeuilsPropresDeLaFranchise from './SeuilsPropresDeLaFranchise'
import type { LectureDesNaturesDeRecette } from '../../lib/naturesDeRecetteLecture'
import { PHRASE_HORS_DE_LA_FRANCHISE } from '../../lib/naturesDeRecetteVue'
import { COUPURE_AVANT_LA_REPONSE } from '../../lib/coupureDuReseau'

// LA CASE « PROFESSION À SEUILS PROPRES » DANS L'ONGLET TVA (TVA4-Q1 (A)) : drapeau baissé, rien ne s'affiche ni ne se lit ; levé,
// « Chargement… » avant le retour, aucune case sur une lecture ratée, cocher et décocher confirmés qui nomment, un envoi pour deux
// clics dans le même `act`, ni auteur ni date envoyés, la ligne lue, une ligne non rendue dite, la relecture ; hors de la
// franchise, la case dite sans effet.

const faux = vi.hoisted(() => ({
  lecture: null as LectureDesNaturesDeRecette | null,
  lectures: [] as boolean[],
  ecritures: [] as { table: string; geste: string; valeurs?: unknown; filtres: [string, unknown][] }[],
  retenir: [] as (() => void)[],
  reponse: { data: { dossier_id: 'd1' } as unknown, error: null as unknown },
}))

vi.mock('../../lib/naturesDeRecetteLecture', () => ({
  lireLesNaturesDeRecette: (_d: string, avecLesCategories: boolean) => {
    faux.lectures.push(avecLesCategories)
    return faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {})
  },
}))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const e: { table: string; geste: string; valeurs?: unknown; filtres: [string, unknown][] } = { table, geste: '', filtres: [] }
      const fin = () => new Promise((r) => { faux.retenir.push(() => r(faux.reponse)) })
      const q = {
        insert: (v: unknown) => { e.geste = 'insert'; e.valeurs = v; faux.ecritures.push(e); return q },
        delete: () => { e.geste = 'delete'; faux.ecritures.push(e); return q },
        eq: (c: string, v: unknown) => { e.filtres.push([c, v]); return q },
        select: () => q,
        maybeSingle: fin,
      }
      return q
    },
  },
}))

afterEach(() => {
  faux.lecture = null; faux.lectures = []; faux.ecritures = []; faux.retenir = []
  faux.reponse = { data: { dossier_id: 'd1' }, error: null }
  vi.restoreAllMocks()
})

const lue = (cochee: boolean): LectureDesNaturesDeRecette => ({
  dossierId: 'd1', etat: 'lues', natures: [], categories: null,
  seuilsPropres: cochee ? { dossier_id: 'd1', pose_par: 'u1', pose_le: '2026-12-08' } : null,
})
const monter = (prevus = true, statut: 'franchise' | 'redevable' = 'franchise') =>
  render(<SeuilsPropresDeLaFranchise dossierId="d1" statut={statut} prevus={prevus} />)
const laCase = () => screen.findByRole('checkbox', { name: /^Profession à seuils propres/ }) as Promise<HTMLInputElement>

describe('la case « profession à seuils propres »', () => {
  it('drapeau baissé : rien ne s’affiche ni ne se lit', () => {
    faux.lecture = lue(false)
    const { container } = monter(false)
    expect(container.innerHTML).toBe('')
    expect(faux.lectures).toEqual([])
  })

  it('l’onglet TVA passe le drapeau de la migration et le statut', () => {
    const onglet = readFileSync(resolve(__dirname, 'TvaTab.tsx'), 'utf8')
    expect(onglet).toContain('<SeuilsPropresDeLaFranchise dossierId={dossierId} statut={statutTva} prevus={NATURES_ET_SEUILS_PROPRES_PREVUS} />')
  })

  it('levé : « Chargement… » avant le retour, aucune case ; la lecture sans les catégories', () => {
    monter()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(faux.lectures).toEqual([false])
  })

  it('une lecture ratée : dite, aucune case', async () => {
    faux.lecture = { dossierId: 'd1', etat: 'illisibles', motif: 'refus' }
    monter()
    await screen.findByText(/La case « profession à seuils propres »/)
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('cocher : la confirmation qui nomme, un envoi pour deux clics, ni auteur ni date, la relecture', async () => {
    faux.lecture = lue(false)
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const c = await laCase()
    expect(c.checked).toBe(false)
    act(() => { fireEvent.click(c); fireEvent.click(c) })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(/^Cocher « profession à seuils propres » pour ce dossier/)
    expect(faux.ecritures).toEqual([{ table: 'professions_a_seuils_propres', geste: 'insert', valeurs: { dossier_id: 'd1' }, filtres: [] }])
    const avant = faux.lectures.length
    await act(async () => { faux.retenir.forEach((r) => r()) })
    await waitFor(() => expect(faux.lectures.length).toBe(avant + 1))
    expect((await screen.findByRole('status')).textContent).toContain('est cochée pour ce dossier')
  })

  it('une écriture refusée, ou sans ligne rendue, se dit', async () => {
    faux.lecture = lue(false)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    fireEvent.click(await laCase())
    faux.reponse = { data: null, error: null }
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect((await screen.findByRole('alert')).textContent).toContain('La case n’est pas cochée')
  })

  // RELECTURE ADVERSE DU 12/12/2026 (créer un dossier et le régler) : la réponse perdue se disait « La case n’est pas cochée :
  // La connexion à internet s’est coupée avant la réponse : … a peut-être abouti » — un refus affirmé sur une issue inconnue.
  it('une connexion coupée ne dit pas la case « pas cochée » ni « pas décochée » : l’issue est inconnue', async () => {
    faux.lecture = lue(false)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const vue = monter()
    fireEvent.click(await laCase())
    faux.reponse = { data: null, error: { message: 'TypeError: Load failed' } }
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect((await screen.findByRole('alert')).textContent).toBe(COUPURE_AVANT_LA_REPONSE)
    vue.unmount()
    faux.retenir = []
    faux.lecture = lue(true)
    monter()
    fireEvent.click(await laCase())
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect((await screen.findByRole('alert')).textContent).toBe(COUPURE_AVANT_LA_REPONSE)
  })

  it('décocher : la confirmation qui nomme, la ligne retirée lue, une ligne non rendue dite ; la date de la pose dite', async () => {
    faux.lecture = lue(true)
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const c = await laCase()
    expect(c.checked).toBe(true)
    expect(screen.getByText('Cochée le 08/12/2026.')).toBeTruthy()
    faux.reponse = { data: null, error: null }
    act(() => { fireEvent.click(c); fireEvent.click(c) })
    expect(confirmer.mock.calls[0][0]).toMatch(/^Décocher « profession à seuils propres »/)
    expect(faux.ecritures).toEqual([{ table: 'professions_a_seuils_propres', geste: 'delete', filtres: [['dossier_id', 'd1']] }])
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect((await screen.findByRole('alert')).textContent).toContain('La case n’est pas décochée')
  })

  it('une confirmation refusée n’envoie rien ; hors de la franchise, la case se dit sans effet', async () => {
    faux.lecture = lue(false)
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    monter(true, 'redevable')
    fireEvent.click(await laCase())
    expect(faux.ecritures).toEqual([])
    expect(screen.getByText(PHRASE_HORS_DE_LA_FRANCHISE)).toBeTruthy()
  })
})
