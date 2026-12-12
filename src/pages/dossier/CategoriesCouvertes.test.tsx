import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CategoriesCouvertes from './CategoriesCouvertes'
import { REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES } from '../../lib/categoriesCouvertesEnBase'
import type { LectureDesCategoriesCouvertes } from '../../lib/categoriesCouvertesLecture'
import type { CategorieDeLaListe, MarqueLue } from '../../lib/categoriesCouvertesVue'

// LA MARQUE « COUVERT PAR LES 2 % » DANS LA SECTION DES DÉDUCTIONS DU MÉDECIN (MEDS3) : drapeau baissé, rien ne s'affiche ni ne se
// lit ; levé, « Chargement… » avant le retour, aucune case sur une lecture ratée, une commune dite sous le refus de la garde sans
// case, la pose et le retrait confirmés qui nomment, un envoi pour deux clics dans le même `act`, ni auteur ni date envoyés, la
// suppression qui lit sa ligne, la relecture ; l'attention du renoncement seulement l'option choisie.

const faux = vi.hoisted(() => ({
  lecture: null as LectureDesCategoriesCouvertes | null,
  lectures: 0,
  ecritures: [] as { table: string; geste: string; valeurs?: unknown; filtres: [string, unknown][] }[],
  retenir: [] as (() => void)[],
  reponse: { data: { id: 'k1' } as unknown, error: null as unknown },
}))

vi.mock('../../lib/categoriesCouvertesLecture', () => ({
  lireLesCategoriesCouvertes: () => { faux.lectures++; return faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {}) },
}))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const e: { table: string; geste: string; valeurs?: unknown; filtres: [string, unknown][] } = { table, geste: '', filtres: [] }
      const fin = () => new Promise((r) => { faux.retenir.push(() => r(faux.reponse)) })
      const q = {
        insert: (v: unknown) => { e.geste = 'insert'; e.valeurs = v; faux.ecritures.push(e); return fin() },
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
  faux.lecture = null; faux.lectures = 0; faux.ecritures = []; faux.retenir = []
  faux.reponse = { data: { id: 'k1' }, error: null }
  vi.restoreAllMocks()
})

const receptions: CategorieDeLaListe = { id: 'c1', dossier_id: 'd1', libelle: 'Réceptions', compte_comptable: '625700' }
const cadeaux: CategorieDeLaListe = { id: 'c2', dossier_id: 'd1', libelle: 'Cadeaux', compte_comptable: '623400' }
const commune: CategorieDeLaListe = { id: 'c0', dossier_id: null, libelle: 'Frais divers', compte_comptable: '628000' }
const marque: MarqueLue = { id: 'k2', dossier_id: 'd1', categorie_id: 'c2' }
const lue = (o: Partial<Extract<LectureDesCategoriesCouvertes, { etat: 'lues' }>> = {}): LectureDesCategoriesCouvertes => ({
  dossierId: 'd1', annee: 2026, etat: 'lues', categories: [commune, receptions, cadeaux], marques: [marque],
  depenses: { etat: 'lues', depenses: [] }, ...o,
})
const monter = (prevues = true, option: boolean | null = null) =>
  render(<CategoriesCouvertes dossierId="d1" annee={2026} option={option} prevues={prevues} />)
const caseDe = (libelle: string) => screen.getByRole('checkbox', { name: new RegExp(`^${libelle}`) }) as HTMLInputElement

describe('la marque « couvert par les 2 % » des catégories du dossier', () => {
  it('drapeau baissé : rien ne s’affiche ni ne se lit', () => {
    faux.lecture = lue()
    const { container } = monter(false)
    expect(container.innerHTML).toBe('')
    expect(faux.lectures).toBe(0)
  })

  it('la section passe le drapeau de la migration, l’année et l’option lue', () => {
    const section = readFileSync(resolve(__dirname, 'DeductionsDuMedecin.tsx'), 'utf8')
    expect(section).toContain('<CategoriesCouvertes dossierId={dossierId} annee={annee} option={ligne?.option_2_pourcent ?? null} prevues={CATEGORIES_COUVERTES_PREVUES} />')
  })

  it('levé : « Chargement… » avant le retour, aucune case', () => {
    monter()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('une lecture ratée : dite, aucune case', async () => {
    faux.lecture = { dossierId: 'd1', annee: 2026, etat: 'illisibles', motif: 'refus' }
    monter()
    await screen.findByText(/Les catégories couvertes par les 2 %/)
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('une catégorie du dossier cochée ou non, une commune sous le refus de la garde, sans case', async () => {
    faux.lecture = lue()
    monter()
    expect((await screen.findByRole('checkbox', { name: /^Réceptions/ }) as HTMLInputElement).checked).toBe(false)
    expect(caseDe('Cadeaux').checked).toBe(true)
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    expect(screen.getByText(new RegExp(`Frais divers \\(628000\\) — ${REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES.categorieHorsDuDossier.slice(0, 40)}`))).toBeTruthy()
  })

  it('poser : la confirmation qui nomme, un envoi pour deux clics, ni auteur ni date, la relecture', async () => {
    faux.lecture = lue()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const c = await screen.findByRole('checkbox', { name: /^Réceptions/ })
    act(() => { fireEvent.click(c); fireEvent.click(c) })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toContain('Marquer « Réceptions » couvert par les 2 %')
    expect(faux.ecritures).toEqual([{ table: 'categories_couvertes_par_les_2_pourcent', geste: 'insert', valeurs: { dossier_id: 'd1', categorie_id: 'c1' }, filtres: [] }])
    const avant = faux.lectures
    await act(async () => { faux.retenir.forEach((r) => r()) })
    await waitFor(() => expect(faux.lectures).toBe(avant + 1))
    expect((await screen.findByRole('status')).textContent).toContain('« Réceptions » est marquée couvert par les 2 %')
  })

  it('une pose refusée par la base se dit', async () => {
    faux.lecture = lue()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    fireEvent.click(await screen.findByRole('checkbox', { name: /^Réceptions/ }))
    faux.reponse = { data: null, error: { message: REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES.categorieHorsDuDossier } }
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect((await screen.findByRole('alert')).textContent).toContain('La marque n’est pas posée')
  })

  // Relecture adverse de la Clôture (12/12/2026) : « La marque n’est pas posée : … a peut-être abouti » se contredisait.
  it('une pose partie sans réponse se dit « peut-être posée », jamais « n’est pas posée », et la liste se relit', async () => {
    faux.lecture = lue()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    fireEvent.click(await screen.findByRole('checkbox', { name: /^Réceptions/ }))
    const avant = faux.lectures
    faux.reponse = { data: null, error: { message: 'TypeError: Failed to fetch' } }
    await act(async () => { faux.retenir.forEach((r) => r()) })
    const alerte = await screen.findByRole('alert')
    expect(alerte.textContent).toMatch(/la marque est peut-être posée/)
    expect(alerte.textContent).not.toMatch(/n’est pas posée|Failed to fetch/)
    expect(faux.lectures).toBe(avant + 1)
  })

  it('retirer : la confirmation qui nomme, la ligne lue, une ligne non rendue dite', async () => {
    faux.lecture = lue()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const c = await screen.findByRole('checkbox', { name: /^Cadeaux/ })
    faux.reponse = { data: null, error: null }
    act(() => { fireEvent.click(c); fireEvent.click(c) })
    expect(confirmer.mock.calls[0][0]).toContain('Retirer la marque « couvert par les 2 % » de « Cadeaux »')
    expect(faux.ecritures).toEqual([{ table: 'categories_couvertes_par_les_2_pourcent', geste: 'delete', filtres: [['id', 'k2']] }])
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect((await screen.findByRole('alert')).textContent).toContain('La marque n’est pas retirée')
  })

  it('une confirmation refusée n’envoie rien', async () => {
    faux.lecture = lue()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    monter()
    fireEvent.click(await screen.findByRole('checkbox', { name: /^Réceptions/ }))
    expect(faux.ecritures).toEqual([])
  })

  it('l’attention du renoncement : l’option choisie et une dépense marquée ; muette sinon ; des dépenses illisibles dites', async () => {
    faux.lecture = lue({ depenses: { etat: 'lues', depenses: [{ origine: 'piece', categorie_id: 'c2' }] } })
    const a = monter(true, true)
    expect(await screen.findByText(/Attention : L’option des 2 % est choisie pour 2026, et 1 pièce de dépense de 2026 est classée/)).toBeTruthy()
    a.unmount()
    const b = monter(true, false)
    await screen.findByRole('checkbox', { name: /^Cadeaux/ })
    expect(document.querySelector('[data-attention-du-renoncement]')).toBeNull()
    b.unmount()
    faux.lecture = lue({ depenses: { etat: 'illisibles', motif: 'les pièces : refus' } })
    monter(true, true)
    expect(await screen.findByText(/Les dépenses de 2026 ne sont pas lues en entier \(les pièces : refus\)/)).toBeTruthy()
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
  })
})
