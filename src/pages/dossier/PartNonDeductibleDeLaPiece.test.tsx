import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PartNonDeductibleDeLaPiece from './PartNonDeductibleDeLaPiece'
import { INVITE_DE_LA_RAISON, REFUS_DES_FONCTIONS_DE_LA_PART, type PieceEtSaPart } from '../../lib/partNonDeductibleVue'
import type { LectureDeLaPart } from '../../lib/partNonDeductibleLecture'

// LA PART NON DÉDUCTIBLE DANS LA FICHE D'UNE PIÈCE (conception 64, § 8, point 4) : drapeau baissé, rien ne s'affiche ni ne se lit ;
// levé, « Chargement… » avant le retour, les trois gestes par leur fonction seule, la confirmation qui nomme, un appel pour deux
// clics dans le même `act`, la relecture avant de relâcher, les refus dits avant le clic, aucun geste sur une lecture ratée, une
// pièce validée en lecture seule, et Entrée dans un champ qui n'enregistre pas la fiche.

const faux = vi.hoisted(() => ({
  leve: false,
  lecture: null as LectureDeLaPart | null,
  lectures: 0,
  appels: [] as { nom: string; args: Record<string, unknown> }[],
  retenir: [] as (() => void)[],
  erreur: null as unknown,
}))

vi.mock('../../lib/partNonDeductible', async (original) => {
  const reel = await original<typeof import('../../lib/partNonDeductible')>()
  return { ...reel, get PART_NON_DEDUCTIBLE_PREVUE() { return faux.leve } }
})
vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: Record<string, unknown>) => {
      faux.appels.push({ nom, args })
      return new Promise((r) => { faux.retenir.push(() => r({ data: null, error: faux.erreur })) })
    },
  },
}))
vi.mock('../../lib/partNonDeductibleLecture', () => ({
  lireLaPartDeLaPiece: () => { faux.lectures++; return faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {}) },
}))

afterEach(() => {
  faux.leve = false; faux.lecture = null; faux.lectures = 0; faux.appels = []; faux.retenir = []; faux.erreur = null
  vi.restoreAllMocks()
})

const piece = (p: Partial<PieceEtSaPart> = {}): PieceEtSaPart => ({
  id: 'p1', dossier_id: 'd1', nom_fichier: 'restaurant.pdf', type_piece: 'achat', statut: 'a_valider', date_piece: '2026-03-12',
  montant_ttc: 40, part_personnelle_raison: null, part_personnelle_centimes: null, repas_nombre: null,
  repas_valeur_domicile_centimes: null, repas_limite_centimes: null, usage_pro_numerateur: null, usage_pro_denominateur: null,
  part_personnelle_posee_par: null, part_personnelle_posee_le: null, ...p,
})
const lue = (p: Partial<PieceEtSaPart> = {}, immobilisee = false): LectureDeLaPart =>
  ({ etat: 'lue', dossierId: 'd1', pieceId: 'p1', piece: piece(p), immobilisee })
const posee = { part_personnelle_raison: 'repas', part_personnelle_centimes: 1650, repas_nombre: 3, repas_valeur_domicile_centimes: 550,
  repas_limite_centimes: 2140, part_personnelle_posee_par: 'u1', part_personnelle_posee_le: '2026-03-13' } as const
const espaces = (t: string | null) => (t ?? '').replace(/\s/g, ' ')

function monter(figeePar: string | null = null) {
  const soumise = vi.fn((e: Event) => e.preventDefault())
  // La fiche y relit la version de la pièce (FichePiece.partNonDeductible.test.tsx joue le parcours entier).
  const apresUnGeste = vi.fn(() => Promise.resolve())
  const rendu = render(
    <form onSubmit={(e) => soumise(e.nativeEvent)}>
      <PartNonDeductibleDeLaPiece dossierId="d1" pieceId="p1" figeePar={figeePar} apresUnGeste={apresUnGeste} />
    </form>,
  )
  return { ...rendu, soumise, apresUnGeste }
}

describe('la part non déductible dans la fiche d’une pièce', () => {
  it('drapeau baissé : rien ne s’affiche ni ne se lit', () => {
    faux.lecture = lue()
    const { container } = monter()
    expect(container.querySelector('form')?.innerHTML).toBe('')
    expect(faux.lectures).toBe(0)
  })

  it('levé : « Chargement… » avant le retour, puis la pièce sans part et l’invite', async () => {
    faux.leve = true
    monter()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('poser une part de repas : le refus avant le clic, la confirmation qui nomme, un appel pour deux clics, la relecture', async () => {
    faux.leve = true
    faux.lecture = lue()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { soumise, apresUnGeste } = monter()
    expect(await screen.findByText('Aucune part personnelle : la pièce entière compte en charge.')).toBeTruthy()
    const bouton = screen.getByRole('button', { name: 'Poser la part' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    // PND-RAISON-Q1 (A) : aucune raison d'emblée, ni champ ni part tant qu'elle n'est pas choisie.
    expect((screen.getByLabelText('Raison') as HTMLSelectElement).value).toBe('')
    expect(screen.queryByLabelText('Nombre de repas de la note')).toBeNull()
    expect(screen.getByText(INVITE_DE_LA_RAISON)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Raison'), { target: { value: 'repas' } })
    expect(bouton.disabled).toBe(true)
    const champ = screen.getByLabelText('Nombre de repas de la note')
    fireEvent.change(champ, { target: { value: '0' } })
    expect(screen.getByText(REFUS_DES_FONCTIONS_DE_LA_PART.nombreDeRepas)).toBeTruthy()
    expect(bouton.disabled).toBe(true)
    fireEvent.change(champ, { target: { value: '3' } })
    expect(espaces(screen.getByText(/^Part personnelle :/).textContent)).toBe('Part personnelle : 16,50 € ; part déductible : 23,50 €.')
    fireEvent.keyDown(champ, { key: 'Enter' })
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toContain('« restaurant.pdf »')
    expect(faux.appels).toEqual([{ nom: 'poser_part_des_repas', args: {
      p_piece_id: 'p1', p_nombre: 3, p_millesime: 2026, p_valeur_domicile_centimes: 550, p_limite_centimes: 2140, p_part_centimes: 1650,
    } }])
    const avant = faux.lectures
    faux.lecture = lue(posee)
    await act(async () => { faux.retenir.forEach((r) => r()) })
    await waitFor(() => expect(faux.lectures).toBe(avant + 1))
    expect(await screen.findByText('La part personnelle est posée.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remplacer la part' })).toBeTruthy()
    expect(apresUnGeste).toHaveBeenCalledTimes(1)
    expect(soumise).not.toHaveBeenCalled()
  })

  it('poser une part d’usage mixte : un pourcentage entier, sa fonction seule', async () => {
    faux.leve = true
    faux.lecture = lue({ montant_ttc: 123.45 })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    fireEvent.change(await screen.findByLabelText('Raison'), { target: { value: 'usage_mixte' } })
    const champ = screen.getByLabelText('Part professionnelle (%)')
    fireEvent.change(champ, { target: { value: '100' } })
    expect(screen.getByText(REFUS_DES_FONCTIONS_DE_LA_PART.fraction)).toBeTruthy()
    fireEvent.change(champ, { target: { value: '70' } })
    expect(screen.getByText(/arrondie au centime inférieur/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Poser la part' }))
    expect(faux.appels).toEqual([{ nom: 'poser_part_d_usage_mixte', args: { p_piece_id: 'p1', p_numerateur: 70, p_denominateur: 100, p_part_centimes: 3704 } }])
  })

  it('« Remplacer la part » s’ouvre sur le genre de la part en place, ses valeurs préremplies', async () => {
    faux.leve = true
    faux.lecture = lue({ part_personnelle_raison: 'usage_mixte', part_personnelle_centimes: 1200, usage_pro_numerateur: 70,
      usage_pro_denominateur: 100, part_personnelle_posee_par: 'u1', part_personnelle_posee_le: '2026-03-13' })
    const premier = monter()
    expect(await screen.findByRole('button', { name: 'Remplacer la part' })).toBeTruthy()
    expect((screen.getByLabelText('Raison') as HTMLSelectElement).value).toBe('usage_mixte')
    expect((screen.getByLabelText('Part professionnelle (%)') as HTMLInputElement).value).toBe('70')
    expect(screen.queryByLabelText('Nombre de repas de la note')).toBeNull()
    premier.unmount()
    faux.lecture = lue(posee)
    monter()
    expect(await screen.findByRole('button', { name: 'Remplacer la part' })).toBeTruthy()
    expect((screen.getByLabelText('Raison') as HTMLSelectElement).value).toBe('repas')
    expect((screen.getByLabelText('Nombre de repas de la note') as HTMLInputElement).value).toBe('3')
  })

  it('retirer : la part dite, la confirmation refusée n’envoie rien, le refus de la base se dit', async () => {
    faux.leve = true
    faux.lecture = lue(posee)
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    monter()
    expect(espaces((await screen.findByText(/^Repas pris sur le lieu d’exercice :/)).textContent))
      .toBe('Repas pris sur le lieu d’exercice : 16,50 € personnels, 23,50 € déductibles (posée le 13/03/2026).')
    const retirer = screen.getByRole('button', { name: 'Retirer la part' })
    fireEvent.click(retirer)
    expect(faux.appels).toEqual([])
    confirmer.mockReturnValue(true)
    faux.erreur = { message: REFUS_DES_FONCTIONS_DE_LA_PART.aucunePart, code: '23514' }
    act(() => { fireEvent.click(retirer); fireEvent.click(retirer) })
    expect(faux.appels).toEqual([{ nom: 'retirer_part_personnelle', args: { p_piece_id: 'p1' } }])
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByText(`La part n’est pas retirée : ${REFUS_DES_FONCTIONS_DE_LA_PART.aucunePart}`)).toBeTruthy()
  })

  // Relecture adverse du câblage des gestes d'une pièce (12/12/2026) : la réponse perdue disait « La part n’est pas posée : La
  // connexion […] un enregistrement a peut-être abouti », l'échec affirmé et démenti dans la même phrase.
  it('une connexion coupée ne se dit pas « n’est pas posée » ni « n’est pas retirée » : l’issue inconnue, la part relue', async () => {
    faux.leve = true
    faux.lecture = lue()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const premier = monter()
    fireEvent.change(await screen.findByLabelText('Raison'), { target: { value: 'repas' } })
    fireEvent.change(screen.getByLabelText('Nombre de repas de la note'), { target: { value: '3' } })
    faux.erreur = { message: 'TypeError: Load failed' }
    fireEvent.click(screen.getByRole('button', { name: 'Poser la part' }))
    const avant = faux.lectures
    await act(async () => { faux.retenir.forEach((r) => r()) })
    await waitFor(() => expect(faux.lectures).toBe(avant + 1))
    const dit = await screen.findByText(/connexion à internet s’est coupée avant la réponse/)
    expect(dit.textContent).toContain('la part est peut-être posée. Relisez la pièce une fois le réseau revenu')
    expect(dit.textContent).not.toMatch(/n’est pas posée|Load failed/)
    premier.unmount()
    faux.appels = []; faux.retenir = []
    faux.lecture = lue(posee)
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer la part' }))
    await act(async () => { faux.retenir.forEach((r) => r()) })
    const retrait = await screen.findByText(/connexion à internet s’est coupée avant la réponse/)
    expect(retrait.textContent).toContain('la part est peut-être retirée. Relisez la pièce une fois le réseau revenu')
    expect(retrait.textContent).not.toMatch(/n’est pas retirée|Load failed/)
  })

  it('une lecture ratée le dit et n’offre aucun geste', async () => {
    faux.leve = true
    faux.lecture = { etat: 'illisible', dossierId: 'd1', pieceId: 'p1', motif: 'lecture refusée' }
    monter()
    expect(await screen.findByText(/La part non déductible de la pièce n.a pas pu être lue en entier/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('une pièce validée, figée ou immobilisée : en lecture seule, la raison dite', async () => {
    faux.leve = true
    faux.lecture = lue({ ...posee, statut: 'validee' })
    const premier = monter()
    expect(await screen.findByText(/^Cette pièce est validée/)).toBeTruthy()
    expect(screen.getByText(/^Repas pris sur le lieu d’exercice :/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    premier.unmount()
    faux.lecture = lue()
    const second = monter('L’exercice 2025 est validé')
    expect(await screen.findByText(/^L’exercice 2025 est validé : cette pièce justifie une écriture validée/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    second.unmount()
    faux.lecture = lue({}, true)
    monter()
    expect(await screen.findByText(REFUS_DES_FONCTIONS_DE_LA_PART.immobilisee)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
