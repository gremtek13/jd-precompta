import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import type { Categorie } from '../../lib/types'
import CategoriesDeLaBalance from './CategoriesDeLaBalance'
import CategoriesDuDossierCard from './CategoriesDuDossierCard'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'

// Les deux écrans de PC7, le drapeau `CATEGORIES_DU_DOSSIER_PREVUES` levé par un accesseur (baissé, la carte ne rend rien) :
// « Chargement… » avant la lecture, aucun geste sur une lecture partielle, la création sous verrou, rien de coché d'avance.
const garde = vi.hoisted(() => ({ leve: true }))
vi.mock('../../lib/categoriesDuDossier', async (original) => {
  const vrai = await original<typeof import('../../lib/categoriesDuDossier')>()
  return { ...vrai, get CATEGORIES_DU_DOSSIER_PREVUES() { return garde.leve } }
})
const lecture = vi.hoisted(() => ({ lire: vi.fn(), emplois: vi.fn(), creer: vi.fn(), modifier: vi.fn(), supprimer: vi.fn() }))
vi.mock('../../lib/categoriesDuDossierLecture', () => ({
  lireLesCategoriesDuDossier: lecture.lire, lireLesEmplois: lecture.emplois, creerLesCategories: lecture.creer,
  modifierLaCategorie: lecture.modifier, supprimerLaCategorie: lecture.supprimer,
}))

// La section des natures de recette (NaturesDeRecette.tsx), montée sous la carte, écrit par le client : son drapeau
// `NATURES_ET_SEUILS_PROPRES_PREVUS` baissé, elle ne rend ni ne lit rien, et son propre test l'éprouve levé.
vi.mock('../../lib/supabase', () => ({ supabase: {} }))

const commune = (c: Partial<Categorie>): Categorie => ({
  id: 'c1', dossier_id: null, code: 'loyer', libelle: 'Loyer', ordre: 0, compte_comptable: '613200', poste_2035: 'Loyers et charges locatives', ...c,
})
const LUES = { dossierId: 'd1', etat: 'lues' as const, categories: [commune({})] }

beforeEach(() => {
  garde.leve = true
  for (const f of Object.values(lecture)) f.mockReset()
})

describe('la carte des catégories du dossier', () => {
  it('baissé, ne rend ni ne lit rien', () => {
    garde.leve = false
    const { container } = render(<CategoriesDuDossierCard dossierId="d1" plan={PLAN_PAR_DEFAUT} />)
    expect(container.textContent).toBe('')
    expect(lecture.lire).not.toHaveBeenCalled()
  })
  it('« Chargement… » avant la lecture, puis aucun geste sur une lecture partielle', async () => {
    let rendre: (v: unknown) => void = () => {}
    lecture.lire.mockReturnValue(new Promise((r) => { rendre = r }))
    render(<CategoriesDuDossierCard dossierId="d1" plan={PLAN_PAR_DEFAUT} />)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Créer/ })).toBeNull()
    await act(async () => { rendre({ dossierId: 'd1', etat: 'incompletes', motif: 'lecture incomplète' }) })
    expect(screen.getByText(/n’ont pas été lues en entier/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Créer/ })).toBeNull()
  })
  it('crée sous verrou : deux clics, une écriture, au code stable et au poste choisi', async () => {
    lecture.lire.mockResolvedValue(LUES)
    lecture.creer.mockImplementation(() => new Promise((r) => setTimeout(() => r({ ok: true }), 0)))
    render(<CategoriesDuDossierCard dossierId="d1" plan={PLAN_PAR_DEFAUT} />)
    const bouton = await screen.findByRole('button', { name: 'Créer la catégorie' })
    expect((bouton as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Libellé (lu par le client)'), { target: { value: 'Petit matériel' } })
    fireEvent.change(screen.getByLabelText('Compte'), { target: { value: '6063' } })
    fireEvent.change(screen.getByLabelText('Poste de la 2035'), { target: { value: 'Achats' } })
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    await waitFor(() => expect(lecture.lire).toHaveBeenCalledTimes(2))
    expect(lecture.creer).toHaveBeenCalledTimes(1)
    expect(lecture.creer).toHaveBeenCalledWith('d1', [{ code: 'dossier_606300', libelle: 'Petit matériel', compte_comptable: '606300', poste_2035: 'Achats' }])
  })
  it('tient le verrou jusqu’à la relecture : une catégorie supprimée n’offre plus « Modifier » le temps qu’elle revienne', async () => {
    const propre = commune({ id: 'p1', dossier_id: 'd1', code: 'dossier_606300', libelle: 'Petit matériel', compte_comptable: '606300', poste_2035: 'Achats' })
    let rendre: (v: unknown) => void = () => {}
    lecture.lire.mockResolvedValueOnce({ dossierId: 'd1', etat: 'lues', categories: [commune({}), propre] })
      .mockReturnValueOnce(new Promise((r) => { rendre = r }))
    lecture.emplois.mockResolvedValue({ categorieId: 'p1', etat: 'lus', emplois: {
      pieces: 0, mouvements: 0, ventilations: 0, operationsDeCaisse: 0, regles: 0, reglesDesTiers: 0, natureDesRecettes: false,
    } })
    lecture.supprimer.mockResolvedValue({ ok: true })
    render(<CategoriesDuDossierCard dossierId="d1" plan={PLAN_PAR_DEFAUT} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer…' }))
    expect(screen.getByText(/Supprimer la catégorie « Petit matériel » \(606300\)/)).toBeTruthy()
    const confirmer = screen.getByRole('button', { name: 'Confirmer la suppression' })
    await act(async () => { fireEvent.click(confirmer); fireEvent.click(confirmer) })
    expect(lecture.supprimer).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(lecture.lire).toHaveBeenCalledTimes(2))
    // La relecture n'est pas revenue : la liste d'avant porte encore la catégorie supprimée, et aucun geste ne s'y offre.
    expect((screen.getByRole('button', { name: 'Modifier' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /Créer la catégorie|Enregistrement…/ }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { rendre({ dossierId: 'd1', etat: 'lues', categories: [commune({})] }) })
    expect(screen.getByText('Aucune catégorie propre à ce dossier.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Modifier' })).toBeNull()
  })
  // Relecture adverse du 13/12/2026 : sur une réponse perdue, la base a pu écrire ; la fenêtre d'édition et la confirmation restaient
  // ouvertes sur la catégorie d'avant — « Confirmer la suppression » une seconde fois disait « rien n'a été supprimé » d'une catégorie
  // supprimée. La liste se relit (toujours) ; les fenêtres se ferment, et la phrase dit « peut-être ».
  describe('une réponse perdue', () => {
    const propre = commune({ id: 'p1', dossier_id: 'd1', code: 'dossier_606300', libelle: 'Petit matériel', compte_comptable: '606300', poste_2035: 'Achats' })
    const EMPLOIS = { categorieId: 'p1', etat: 'lus' as const, emplois: {
      pieces: 0, mouvements: 0, ventilations: 0, operationsDeCaisse: 0, regles: 0, reglesDesTiers: 0, natureDesRecettes: false,
    } }
    async function ouvrirLEdition() {
      lecture.lire.mockResolvedValue({ dossierId: 'd1', etat: 'lues', categories: [commune({}), propre] })
      lecture.emplois.mockResolvedValue(EMPLOIS)
      render(<CategoriesDuDossierCard dossierId="d1" plan={PLAN_PAR_DEFAUT} />)
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }))
      await screen.findByRole('button', { name: 'Enregistrer' })
    }

    // Les phrases que rendent les deux fonctions de la lecture (leur test : lib/categoriesDuDossierLecture.test.ts).
    const COUPURE_SUPPRIMER = gesteDuCabinetCoupe(new TypeError('Load failed'), 'la catégorie est peut-être supprimée', 'les catégories') ?? ''
    const COUPURE_MODIFIER = gesteDuCabinetCoupe(new TypeError('Load failed'), 'la catégorie est peut-être modifiée', 'les catégories') ?? ''

    it('une suppression coupée ferme la confirmation et la fenêtre, relit, dit « peut-être »', async () => {
      await ouvrirLEdition()
      lecture.supprimer.mockResolvedValue({ ok: false, refus: COUPURE_SUPPRIMER })
      fireEvent.click(screen.getByRole('button', { name: 'Supprimer…' }))
      lecture.lire.mockResolvedValue({ dossierId: 'd1', etat: 'lues', categories: [commune({})] })
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' })) })
      expect(screen.queryByRole('button', { name: 'Confirmer la suppression' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
      expect(screen.getByText(/la catégorie est peut-être supprimée\. Relisez les catégories/)).toBeTruthy()
      expect(lecture.lire).toHaveBeenCalledTimes(2)
      expect(screen.getByText('Aucune catégorie propre à ce dossier.')).toBeTruthy()
    })

    it('un refus rendu de la base laisse la confirmation et la fenêtre où elles sont', async () => {
      await ouvrirLEdition()
      lecture.supprimer.mockResolvedValue({ ok: false, refus: 'La catégorie n’a pas été supprimée (permission denied).' })
      fireEvent.click(screen.getByRole('button', { name: 'Supprimer…' }))
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' })) })
      expect(screen.getByRole('button', { name: 'Confirmer la suppression' })).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeTruthy()
    })

    it('une modification coupée ferme la fenêtre : la version lue n’est plus celle de la base', async () => {
      await ouvrirLEdition()
      lecture.modifier.mockResolvedValue({ ok: false, refus: COUPURE_MODIFIER })
      fireEvent.change(screen.getByLabelText('Libellé'), { target: { value: 'Petit matériel 2' } })
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' })) })
      expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
      expect(screen.getByText(/la catégorie est peut-être modifiée\. Relisez les catégories/)).toBeTruthy()
      expect(lecture.lire).toHaveBeenCalledTimes(2)
    })
  })

  it('dit le refus du barème avant le clic', async () => {
    lecture.lire.mockResolvedValue(LUES)
    render(<CategoriesDuDossierCard dossierId="d1" plan={PLAN_PAR_DEFAUT} />)
    await screen.findByRole('button', { name: 'Créer la catégorie' })
    fireEvent.change(screen.getByLabelText('Libellé (lu par le client)'), { target: { value: 'Kilomètres' } })
    fireEvent.change(screen.getByLabelText('Compte'), { target: { value: '625110' } })
    expect(screen.getByText(/celui des indemnités kilométriques du plan de ce dossier/)).toBeTruthy()
  })
})

describe('le troisième temps de la carte de la balance', () => {
  const BALANCE = [{ compte: '606400', libelle: 'Fournitures', debit: 12, credit: 0 }, { compte: '613200', libelle: 'Loyer', debit: 600, credit: 0 }]
  it('« Chargement… », puis la proposition, rien de coché ni de deviné, le compte déjà tenu écarté et dit', async () => {
    lecture.lire.mockResolvedValue(LUES)
    render(<CategoriesDeLaBalance dossierId="d1" lignes={BALANCE} plan={PLAN_PAR_DEFAUT} apresCreation={async () => {}} />)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    const case606 = await screen.findByRole('checkbox', { name: 'Créer la catégorie 606400' })
    expect((case606 as HTMLInputElement).checked).toBe(false)
    expect(screen.queryByRole('checkbox', { name: 'Créer la catégorie 613200' })).toBeNull()
    expect(screen.getByText(/déjà le compte de la catégorie « Loyer »/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Créer la catégorie cochée/ })).toBeNull()
    fireEvent.click(case606)
    expect(screen.getByText(/Choisissez le poste de la 2035/)).toBeTruthy()
    expect(lecture.creer).not.toHaveBeenCalled()
  })
  it('tient le verrou jusqu’à la relecture : le compte qu’on vient de créer ne se recoche pas avant qu’elle revienne', async () => {
    let rendre: (v: unknown) => void = () => {}
    lecture.lire.mockResolvedValueOnce(LUES).mockReturnValueOnce(new Promise((r) => { rendre = r }))
    lecture.creer.mockResolvedValue({ ok: true })
    const { container } = render(<CategoriesDeLaBalance dossierId="d1" lignes={BALANCE} plan={PLAN_PAR_DEFAUT} apresCreation={async () => {}} />)
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Créer la catégorie 606400' }))
    fireEvent.change(container.querySelector('#balance-poste-606400')!, { target: { value: 'Achats' } })
    fireEvent.click(screen.getByRole('button', { name: /Créer la catégorie cochée/ }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmer' })) })
    expect(lecture.creer).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(lecture.lire).toHaveBeenCalledTimes(2))
    expect((screen.getByRole('checkbox', { name: 'Créer la catégorie 606400' }) as HTMLInputElement).disabled).toBe(true)
    const creee = commune({ id: 'p9', dossier_id: 'd1', code: 'dossier_606400', libelle: 'Fournitures', compte_comptable: '606400', poste_2035: 'Achats' })
    await act(async () => { rendre({ dossierId: 'd1', etat: 'lues', categories: [commune({}), creee] }) })
    expect(screen.queryByRole('checkbox', { name: 'Créer la catégorie 606400' })).toBeNull()
  })
})
