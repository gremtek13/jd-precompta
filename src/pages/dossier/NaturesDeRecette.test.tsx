import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import NaturesDeRecette from './NaturesDeRecette'
import type { LectureDesNaturesDeRecette } from '../../lib/naturesDeRecetteLecture'
import type { CategorieDeLaListe } from '../../lib/categoriesCouvertesVue'
import { REFUS_SANS_LA_CASE, type NatureDeLaListe } from '../../lib/naturesDeRecetteVue'

// LA NATURE D'UNE CATÉGORIE DE RECETTE SOUS LA CARTE DES CATÉGORIES DU DOSSIER (TVA3-Q1 (A), TVA4-Q1 (A)) : drapeau baissé, rien
// ne s'affiche ni ne se lit ; levé, « Chargement… » avant le retour, aucun choix sur une lecture ratée, les recettes du dossier
// et communes, une charge écartée ; poser, changer (la nature lue retenue) et retirer confirmés qui nomment, un envoi pour deux
// changements dans le même `act`, ni auteur ni date envoyés, la ligne lue, la relecture ; « activité propre » refusée sans la case.

const faux = vi.hoisted(() => ({
  lecture: null as LectureDesNaturesDeRecette | null,
  lectures: [] as boolean[],
  ecritures: [] as { table: string; geste: string; valeurs?: unknown; filtres: [string, unknown][] }[],
  retenir: [] as (() => void)[],
  reponse: { data: { id: 'n9' } as unknown, error: null as unknown },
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
        update: (v: unknown) => { e.geste = 'update'; e.valeurs = v; faux.ecritures.push(e); return q },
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
  faux.reponse = { data: { id: 'n9' }, error: null }
  vi.restoreAllMocks()
})

const commune: CategorieDeLaListe = { id: 'c0', dossier_id: null, libelle: 'Ventes / prestations', compte_comptable: '706000' }
const droits: CategorieDeLaListe = { id: 'c1', dossier_id: 'd1', libelle: 'Droits d’auteur', compte_comptable: '751000' }
const charge: CategorieDeLaListe = { id: 'c2', dossier_id: 'd1', libelle: 'Fournitures', compte_comptable: '606400' }
const exoneree: NatureDeLaListe = { id: 'n0', dossier_id: 'd1', categorie_id: 'c0', nature: 'exoneree', pose_le: '2026-12-08T09:00:00Z' }
const lue = (cochee: boolean, natures: NatureDeLaListe[] = [exoneree]): LectureDesNaturesDeRecette => ({
  dossierId: 'd1', etat: 'lues', natures, categories: [commune, droits, charge],
  seuilsPropres: cochee ? { dossier_id: 'd1', pose_par: 'u1', pose_le: '2026-12-08' } : null,
})
const monter = (prevus = true) => render(<NaturesDeRecette dossierId="d1" prevus={prevus} />)
const choix = (libelle: string) => screen.findByRole('combobox', { name: new RegExp(`^${libelle}`) }) as Promise<HTMLSelectElement>

describe('la nature d’une catégorie de recette', () => {
  it('drapeau baissé : rien ne s’affiche ni ne se lit', () => {
    faux.lecture = lue(true)
    const { container } = monter(false)
    expect(container.innerHTML).toBe('')
    expect(faux.lectures).toEqual([])
  })

  it('la carte des catégories passe le drapeau de la migration, et se relit à chaque catégorie écrite', () => {
    const carte = readFileSync(resolve(__dirname, 'CategoriesDuDossierCard.tsx'), 'utf8')
    expect(carte).toContain('<NaturesDeRecette key={version} dossierId={dossierId} prevus={NATURES_ET_SEUILS_PROPRES_PREVUS} />')
  })

  it('levé : « Chargement… » avant le retour, aucun choix ; la lecture avec les catégories', () => {
    monter()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(faux.lectures).toEqual([true])
  })

  it('une lecture ratée : dite, aucun choix', async () => {
    faux.lecture = { dossierId: 'd1', etat: 'illisibles', motif: 'refus' }
    monter()
    await screen.findByText(/Les natures de recette/)
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('les recettes du dossier et communes, chacune sa nature ; une charge écartée ; « activité propre » fermée sans la case', async () => {
    faux.lecture = lue(false)
    monter()
    expect((await choix('Ventes / prestations')).value).toBe('exoneree')
    expect((await choix('Droits d’auteur')).value).toBe('')
    expect(screen.getAllByRole('combobox')).toHaveLength(2)
    const propre = [...(await choix('Droits d’auteur')).options].find((o) => o.value === 'activite_propre')!
    expect(propre.disabled).toBe(true)
    expect(propre.title).toBe(REFUS_SANS_LA_CASE)
  })

  it('poser : la confirmation qui nomme, un envoi pour deux changements, ni auteur ni date, la relecture', async () => {
    faux.lecture = lue(true)
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const s = await choix('Droits d’auteur')
    act(() => {
      fireEvent.change(s, { target: { value: 'activite_propre' } })
      fireEvent.change(s, { target: { value: 'activite_propre' } })
    })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(/^Dire « Droits d’auteur » \(751000\) de nature « activité propre »/)
    expect(faux.ecritures).toEqual([{
      table: 'natures_de_recette_pour_la_franchise', geste: 'insert', filtres: [],
      valeurs: { dossier_id: 'd1', categorie_id: 'c1', nature: 'activite_propre' },
    }])
    const avant = faux.lectures.length
    await act(async () => { faux.retenir.forEach((r) => r()) })
    await waitFor(() => expect(faux.lectures.length).toBe(avant + 1))
    expect((await screen.findByRole('status')).textContent).toContain('« Droits d’auteur » est dite de nature « activité propre »')
  })

  it('changer : la nature lue retenue ; une ligne non rendue dite', async () => {
    faux.lecture = lue(true)
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const s = await choix('Ventes / prestations')
    faux.reponse = { data: null, error: null }
    act(() => { fireEvent.change(s, { target: { value: 'activite_propre' } }) })
    expect(confirmer.mock.calls[0][0]).toMatch(/de « exonérée » à « activité propre »/)
    expect(faux.ecritures).toEqual([{
      table: 'natures_de_recette_pour_la_franchise', geste: 'update', valeurs: { nature: 'activite_propre' },
      filtres: [['id', 'n0'], ['nature', 'exoneree']],
    }])
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect((await screen.findByRole('alert')).textContent).toContain('la nature a changé depuis')
  })

  it('retirer : la ligne retirée lue ; une confirmation refusée n’envoie rien', async () => {
    faux.lecture = lue(false)
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    monter()
    const s = await choix('Ventes / prestations')
    fireEvent.change(s, { target: { value: '' } })
    expect(confirmer.mock.calls[0][0]).toMatch(/^Retirer la nature « exonérée » de « Ventes \/ prestations »/)
    expect(faux.ecritures).toEqual([])
    confirmer.mockReturnValue(true)
    fireEvent.change(s, { target: { value: '' } })
    expect(faux.ecritures).toEqual([{ table: 'natures_de_recette_pour_la_franchise', geste: 'delete', filtres: [['id', 'n0']] }])
  })
})
