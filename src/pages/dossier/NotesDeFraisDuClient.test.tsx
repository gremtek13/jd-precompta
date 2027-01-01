import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import NotesDeFraisDuClient from './NotesDeFraisDuClient'
import { REFUS_DES_NOTES } from '../../lib/notesDeFrais'
import { LIBELLE_MOTIF_REFUS_NOTE_DE_FRAIS } from '../../lib/droitsAcces'
import type { NoteDeFrais } from '../../lib/notesDeFraisVue'
import type { NotesDeFraisDuDossierLues } from '../../lib/notesDeFraisLecture'
import {
  PHRASE_DES_KILOMETRES, PHRASE_MODELE_INCONNU, PHRASE_NOTE_D_UN_SALARIE_TRESORERIE, PHRASE_NOTE_DE_L_EXPLOITANT_TRESORERIE, PHRASE_POUR_QUI_INCONNU,
  PHRASE_PROPOSE_EXPLOITANT,
} from '../../lib/notesDeFraisEnComptabilite'

// Les notes de frais du client, côté cabinet (étape B8), dans l'onglet Justificatifs : rien sous le drapeau baissé ; rien avant
// le retour ; une lecture partielle n'offre aucun geste ; un brouillon ne se dit qu'en nombre ; approuver sur une confirmation
// qui nomme la note, un envoi pour deux clics ; refuser sous un motif dont le libellé dit que l'auteur le lit, le refus du
// module avant le clic ; déclarer le remboursement.

const faux = vi.hoisted(() => ({
  leve: true,
  justificatif: false,
  millesime: false,
  lecture: null as NotesDeFraisDuDossierLues | null,
  lectures: 0,
  appels: [] as { nom: string; args: Record<string, unknown> }[],
  retenir: [] as (() => void)[],
  erreur: null as unknown,
}))

vi.mock('../../lib/notesDeFrais', async (original) => {
  const vrai = await original<typeof import('../../lib/notesDeFrais')>()
  return {
    ...vrai,
    get NOTES_DE_FRAIS_PREVUES() { return faux.leve },
    get JUSTIFICATIF_AU_NOM_DE_PREVU() { return faux.justificatif },
    get BAREME_DU_DERNIER_MILLESIME_PREVU() { return faux.millesime },
  }
})
vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: Record<string, unknown>) => {
      faux.appels.push({ nom, args })
      return new Promise((r) => { faux.retenir.push(() => r({ data: faux.erreur ? null : {}, error: faux.erreur })) })
    },
  },
}))
vi.mock('../../lib/notesDeFraisLecture', () => ({
  lireLesNotesDeFraisDuDossier: () => { faux.lectures++; return faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {}) },
}))

beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-11T10:00:00Z')) })
afterAll(() => { vi.useRealTimers() })
afterEach(() => {
  faux.leve = true; faux.justificatif = false; faux.millesime = false; faux.lecture = null; faux.lectures = 0; faux.appels = []; faux.retenir = []
  faux.erreur = null
  vi.restoreAllMocks()
})

const note = (n: Partial<NoteDeFrais>): NoteDeFrais => ({
  id: 'n1', dossier_id: 'd1', auteur: 'u1', beneficiaire_salarie: null, date_depense: '2026-11-02', nature: 'repas',
  motif: 'Déjeuner fictif', montant_ttc: 24.5, montant_tva: 0, distance_km: null, vehicule_type: null, puissance_fiscale: null,
  electrique: null, piece_id: 'p1', etat: 'soumise', version: 2, cree_le: '2026-11-02T10:00:00Z', soumise_le: '2026-11-03T10:00:00Z',
  approuvee_le: null, refusee_le: null, motif_refus: null, remboursee_le: null, date_remboursement: null, moyen_remboursement: null,
  ...n,
})
const lue = <T,>(lignes: T[], complete = true) => ({ lignes, complete, motif: complete ? null : 'lecture interrompue' })
const lecture = (notes: NoteDeFrais[], p: Partial<NotesDeFraisDuDossierLues> = {}): NotesDeFraisDuDossierLues => ({
  dossierId: 'd1', lesNotes: lue(notes),
  justificatifs: lue([{ id: 'p1', dossier_id: 'd1', nom_fichier: 'ticket-fictif.pdf', statut: 'a_valider', type_piece: 'achat' as const }]),
  acces: lue([{ id: 'm1', dossier_id: 'd1', user_id: 'u1', droit_achats: true }, { id: 'm2', dossier_id: 'd1', user_id: 'u2', droit_achats: false }]),
  ...p,
})
const carte = (nom: string) => screen.findByRole('listitem', { name: `Note « ${nom} »` })

describe('les notes de frais du client, côté cabinet', () => {
  it('rien sous le drapeau baissé ; rien avant le retour ; une lecture partielle n’offre rien ; un brouillon se compte seulement', async () => {
    faux.leve = false
    const baisse = render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    expect(baisse.container.textContent).toBe('')
    expect(faux.lectures).toBe(0)
    baisse.unmount()
    faux.leve = true
    const premier = render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    premier.unmount()
    faux.lecture = lecture([note({})], { justificatifs: lue([], false) })
    const second = render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    expect(await screen.findByText(/Les notes de frais du client n'ont pas pu être lues/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    second.unmount()
    faux.lecture = lecture([note({ etat: 'brouillon', soumise_le: null })])
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    expect(await screen.findByText(/Un brouillon est en cours/)).toBeTruthy()
    expect(screen.getByText('Le client n’a soumis aucune note de frais.')).toBeTruthy()
    expect(screen.queryByText(/Déjeuner fictif/)).toBeNull()
  })

  it('aucune note, lue en entier : la carte se tait ; lue en partie, elle le dit', async () => {
    faux.leve = true
    faux.lecture = lecture([])
    const vide = render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    await waitFor(() => expect(vide.container.textContent).toBe(''))
    vide.unmount()
    faux.lecture = lecture([], { justificatifs: lue([], false) })
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    expect(await screen.findByText(/Les notes de frais du client n'ont pas pu être lues/)).toBeTruthy()
  })

  it('approuver : une confirmation qui nomme la note, un envoi pour deux clics, à la version lue', async () => {
    faux.lecture = lecture([note({ beneficiaire_salarie: 'Salarié fictif' })])
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    const c = await carte('Repas du 02/11/2026')
    expect(within(c).getByText('Pour le salarié Salarié fictif, saisie par un accès du client')).toBeTruthy()
    expect(within(c).getByText('ticket-fictif.pdf')).toBeTruthy()
    const approuver = within(c).getByRole('button', { name: 'Approuver' })
    act(() => { fireEvent.click(approuver); fireEvent.click(approuver) })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toContain('Repas du 02/11/2026 — « Déjeuner fictif »')
    expect(faux.appels).toEqual([{ nom: 'approuver_note_de_frais', args: { p_note_id: 'n1', p_version_lue: 2 } }])
    const avant = faux.lectures
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(faux.lectures).toBe(avant + 1)
    expect(await screen.findByText('La note est approuvée.')).toBeTruthy()
  })

  it('une connexion coupée pendant l’approbation se dit en français, et que la décision est peut-être enregistrée', async () => {
    faux.lecture = lecture([note({})])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    const c = await carte('Repas du 02/11/2026')
    faux.erreur = { message: 'TypeError: Load failed', details: '', hint: '', code: '' }
    fireEvent.click(within(c).getByRole('button', { name: 'Approuver' }))
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByText(/la décision est peut-être enregistrée/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Load failed|n’est pas approuvée/)
  })

  it('refuser sous un motif que l’auteur lit, le refus avant le clic ; déclarer le remboursement d’une approuvée', async () => {
    faux.lecture = lecture([note({}), note({ id: 'n2', etat: 'approuvee', approuvee_le: '2026-11-04T10:00:00Z', date_depense: '2026-11-01',
      nature: 'transport', motif: 'Train fictif', piece_id: null })])
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    const c = await carte('Repas du 02/11/2026')
    fireEvent.click(within(c).getByRole('button', { name: 'Refuser' }))
    const champ = within(c).getByLabelText(LIBELLE_MOTIF_REFUS_NOTE_DE_FRAIS)
    expect(LIBELLE_MOTIF_REFUS_NOTE_DE_FRAIS).toContain('le lit')
    const refuser = within(c).getByRole('button', { name: 'Refuser la note' }) as HTMLButtonElement
    expect(refuser.disabled).toBe(true)
    expect(within(c).getByText(REFUS_DES_NOTES.motifDuRefus)).toBeTruthy()
    fireEvent.change(champ, { target: { value: 'Sans justificatif lisible' } })
    act(() => { fireEvent.click(refuser) })
    expect(faux.appels).toEqual([{ nom: 'refuser_note_de_frais', args: { p_note_id: 'n1', p_version_lue: 2, p_motif: 'Sans justificatif lisible' } }])
    // NDFREF en production (295) : la confirmation dit le justificatif libéré, comme la base le fait.
    expect(confirmer.mock.calls[0][0]).toContain('libéré de la note')
    await act(async () => { faux.retenir.forEach((r) => r()) })
    faux.appels = []
    faux.retenir = []
    const a = await carte('Transport du 01/11/2026')
    expect(within(a).queryByRole('button', { name: 'Approuver' })).toBeNull()
    fireEvent.click(within(a).getByRole('button', { name: 'Déclarer remboursée' }))
    fireEvent.change(within(a).getByLabelText('Remboursée le'), { target: { value: '2026-10-30' } })
    expect(within(a).getByText(REFUS_DES_NOTES.dateDuRemboursement)).toBeTruthy()
    fireEvent.change(within(a).getByLabelText('Remboursée le'), { target: { value: '2026-11-05' } })
    fireEvent.change(within(a).getByLabelText('Moyen du remboursement'), { target: { value: 'cheque' } })
    fireEvent.click(within(a).getByRole('button', { name: 'Déclarer le remboursement' }))
    expect(faux.appels).toEqual([{ nom: 'rembourser_note_de_frais', args: { p_note_id: 'n2', p_version_lue: 2, p_date: '2026-11-05', p_moyen: 'cheque' } }])
  })
})

// Lot L3 (conception 58, § 2.1) : le type du justificatif d'une note approuvée ou remboursée, dit et signalé, sans rien écrire.
describe('le type du justificatif d’une note (lot L3)', () => {
  const exploitant = () => note({ id: 'n3', etat: 'approuvee', approuvee_le: '2026-11-04T10:00:00Z' })
  const salarie = () => note({
    id: 'n4', etat: 'approuvee', approuvee_le: '2026-11-04T10:00:00Z', beneficiaire_salarie: 'Salarié fictif', nature: 'transport',
    date_depense: '2026-11-01', piece_id: 'p2',
  })
  const pieces = (t1: 'achat' | 'note_frais', t2: 'achat' | 'note_frais') => lue([
    { id: 'p1', dossier_id: 'd1', nom_fichier: 'ticket-fictif.pdf', statut: 'a_valider', type_piece: t1 },
    { id: 'p2', dossier_id: 'd1', nom_fichier: 'billet-fictif.pdf', statut: 'a_valider', type_piece: t2 },
  ])

  it('l’exploitant en « Note de frais », le salarié en « Achat » ; la pièce rangée autrement se signale ; rien ne s’écrit', async () => {
    faux.lecture = lecture([exploitant(), salarie()], { justificatifs: pieces('achat', 'note_frais') })
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    const e = await carte('Repas du 02/11/2026')
    const typeE = within(e).getByRole('note', { name: 'Le type de son justificatif' })
    expect(within(typeE).getByText('Justificatif à ranger')).toBeTruthy()
    expect(within(typeE).getByText(PHRASE_NOTE_DE_L_EXPLOITANT_TRESORERIE)).toBeTruthy()
    expect(within(typeE).getByText(PHRASE_PROPOSE_EXPLOITANT)).toBeTruthy()
    expect(within(typeE).getByText('Son justificatif est rangé en « Achat » : à reprendre dans sa fiche, en « Note de frais ».')).toBeTruthy()
    const s = await carte('Transport du 01/11/2026')
    const typeS = within(s).getByRole('note', { name: 'Le type de son justificatif' })
    expect(within(typeS).getByText(PHRASE_NOTE_D_UN_SALARIE_TRESORERIE)).toBeTruthy()
    expect(within(typeS).getByText('Son justificatif est rangé en « Note de frais » : à reprendre dans sa fiche, en « Achat ».')).toBeTruthy()
    expect(faux.appels).toEqual([])
  })

  it('bien rangé, rien ne se signale ; la confirmation du remboursement de l’exploitant dit le mouvement personnel', async () => {
    faux.lecture = lecture([exploitant(), salarie()], { justificatifs: pieces('note_frais', 'achat') })
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    const e = await carte('Repas du 02/11/2026')
    expect(within(e).queryByText('Justificatif à ranger')).toBeNull()
    expect(within(await carte('Transport du 01/11/2026')).queryByText('Justificatif à ranger')).toBeNull()
    fireEvent.click(within(e).getByRole('button', { name: 'Déclarer remboursée' }))
    fireEvent.change(within(e).getByLabelText('Remboursée le'), { target: { value: '2026-11-05' } })
    fireEvent.change(within(e).getByLabelText('Moyen du remboursement'), { target: { value: 'virement' } })
    fireEvent.click(within(e).getByRole('button', { name: 'Déclarer le remboursement' }))
    expect(confirmer.mock.calls[0]?.[0]).toMatch(/mouvement personnel : la dépense a compté à sa date\.$/)
    expect(faux.appels).toEqual([])
  })

  it('le modèle non relu ne dit pas le type ; les accès non relus ne proposent rien pour une note saisie pour soi', async () => {
    faux.lecture = lecture([exploitant()])
    const sansModele = render(<NotesDeFraisDuClient dossierId="d1" mode={null} />)
    expect(within(await carte('Repas du 02/11/2026')).getByText(PHRASE_MODELE_INCONNU)).toBeTruthy()
    sansModele.unmount()
    faux.lecture = lecture([exploitant()], { acces: lue([], false) })
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    const e = await carte('Repas du 02/11/2026')
    expect(within(e).getByText(PHRASE_POUR_QUI_INCONNU)).toBeTruthy()
    expect(within(e).queryByText('Justificatif à ranger')).toBeNull()
  })
})

// MANQ2-Q2 (A) : ce que la note dit de son justificatif, et l'attention d'une note qui le dit au nom de l'entreprise — sous le
// drapeau de la préparée n° 41 seul ; rien ne se refuse, aucun geste de plus.
describe('au nom de qui est le justificatif, côté cabinet (MANQ2-Q2 (A))', () => {
  const lesNotes = () => [
    note({ id: 'ne', motif: 'Déjeuner fictif E', justificatif_au_nom_de: 'entreprise' }),
    note({ id: 'nb', motif: 'Déjeuner fictif B', date_depense: '2026-11-03', justificatif_au_nom_de: 'beneficiaire' }),
    note({ id: 'nr', motif: 'Déjeuner fictif R', date_depense: '2026-11-04', etat: 'refusee', refusee_le: '2026-11-05T10:00:00Z',
      motif_refus: 'Hors activité', justificatif_au_nom_de: 'entreprise' }),
    note({ id: 'nn', motif: 'Déjeuner fictif N', date_depense: '2026-11-05', justificatif_au_nom_de: null }),
  ]

  it('baissé : rien n’en est dit', async () => {
    faux.lecture = lecture(lesNotes())
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    await carte('Repas du 02/11/2026')
    expect(screen.queryByText(/Le client dit ce justificatif/)).toBeNull()
    expect(screen.queryByText(/Le client n’a pas dit/)).toBeNull()
    expect(screen.queryByRole('note', { name: 'Une facture au nom de l’entreprise' })).toBeNull()
  })

  it('levé : chaque note dit ce qu’elle en dit ; l’attention sur la seule note en cours qui le dit au nom de l’entreprise', async () => {
    faux.justificatif = true
    faux.lecture = lecture(lesNotes())
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    const e = await carte('Repas du 02/11/2026')
    expect(within(e).getByText('Le client dit ce justificatif une facture au nom de l’entreprise.')).toBeTruthy()
    const attention = within(e).getByRole('note', { name: 'Une facture au nom de l’entreprise' })
    expect(attention.textContent).toContain('art. 289 bis')
    expect(attention.textContent).toContain('elle ne se compte qu’une fois')
    const b = await carte('Repas du 03/11/2026')
    expect(within(b).getByText(/au nom du bénéficiaire de la note/)).toBeTruthy()
    expect(within(b).queryByRole('note', { name: 'Une facture au nom de l’entreprise' })).toBeNull()
    const r = await carte('Repas du 04/11/2026')
    expect(within(r).getByText('Le client dit ce justificatif une facture au nom de l’entreprise.')).toBeTruthy()
    expect(within(r).queryByRole('note', { name: 'Une facture au nom de l’entreprise' })).toBeNull()
    const n = await carte('Repas du 05/11/2026')
    expect(within(n).getByText('Le client n’a pas dit au nom de qui est ce justificatif.')).toBeTruthy()
    // Rien de plus à décider : les gestes d'une note soumise, et eux seuls.
    expect(within(e).getAllByRole('button').map((x) => x.textContent)).toEqual(['Approuver', 'Refuser'])
    expect(faux.appels).toEqual([])
  })
})

// KM2027-Q1 (la préparée n° 60) : une note de 2027 calculée au barème de 2026, que la note garde ; le cumul de 2027 lu dans ce
// barème sous le drapeau levé seulement.
describe('le millésime du barème d’une note de kilomètres (KM2027-Q1)', () => {
  const km = (n: Partial<NoteDeFrais>) => note({ nature: 'kilometres', piece_id: null, montant_ttc: 23.81, distance_km: 45,
    vehicule_type: 'voiture', puissance_fiscale: 3, electrique: false, ...n })
  const lesNotes = () => [
    km({ id: 'k1', date_depense: '2027-01-05', motif: 'Visite fictive', millesime_du_bareme: 2026 }),
    km({ id: 'k2', date_depense: '2027-01-06', motif: 'Tournée fictive', montant_ttc: 2700, distance_km: 5000, millesime_du_bareme: 2026 }),
    km({ id: 'k3', date_depense: '2026-11-04', motif: 'Visite fictive 2026', millesime_du_bareme: null }),
  ]

  // notes-de-frais#1 (relecture du 01/01/2027) : rien ne compte une note de kilomètres, et l'écran ne dit plus le contraire.
  it('une note de kilomètres approuvée : la section et la confirmation du remboursement disent qu’elle n’atteint aucune pièce', async () => {
    faux.lecture = lecture([km({ id: 'k4', etat: 'approuvee', approuvee_le: '2026-11-04T10:00:00Z', motif: 'Visite fictive' })])
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    const k = await carte('Kilomètres du 02/11/2026')
    expect(within(k).getByText(PHRASE_DES_KILOMETRES)).toBeTruthy()
    fireEvent.click(within(k).getByRole('button', { name: 'Déclarer remboursée' }))
    fireEvent.change(within(k).getByLabelText('Remboursée le'), { target: { value: '2026-11-05' } })
    fireEvent.change(within(k).getByLabelText('Moyen du remboursement'), { target: { value: 'virement' } })
    fireEvent.click(within(k).getByRole('button', { name: 'Déclarer le remboursement' }))
    const texte = confirmer.mock.calls[0]?.[0] ?? ''
    expect(texte).toContain(PHRASE_DES_KILOMETRES)
    expect(texte).not.toMatch(/a compté|se rapprochera/)
    expect(screen.getByText(/Une note de kilomètres n’a pas de pièce/)).toBeTruthy()
    expect(faux.appels).toEqual([])
  })

  it('la note dit le barème qu’elle garde ; baissé, le cumul de 2027 ne se juge pas (aucun barème de 2027) ; levé, sous celui de 2026', async () => {
    faux.lecture = lecture(lesNotes())
    const baisse = render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    const k1 = await carte('Kilomètres du 05/01/2027')
    expect(within(k1).getByText(/au barème de 2026 \(celui de 2027 n’était pas encore dans l’application\)/)).toBeTruthy()
    expect(within(k1).queryByText(/km en 2027 pour ce type de véhicule/)).toBeNull()
    const k3 = await carte('Kilomètres du 04/11/2026')
    expect(within(k3).getByText(/, au barème de 2026$/)).toBeTruthy()
    baisse.unmount()
    faux.millesime = true
    faux.lecture = lecture(lesNotes())
    render(<NotesDeFraisDuClient dossierId="d1" mode="tresorerie" />)
    const signal = within(await carte('Kilomètres du 05/01/2027')).getByText(/km en 2027 pour ce type de véhicule/)
    expect(signal.textContent).toMatch(/^5\s045 km en 2027 .*\(5\s000 km\).*le cabinet régularise sur l’année\.$/)
    expect(faux.appels).toEqual([])
  })
})
