import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import VehiculesAuReel from './VehiculesAuReel'
import { REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL } from '../../lib/vehiculesAuReelEnBase'
import type { LectureDeLaSectionDesVehicules } from '../../lib/vehiculesAuReelLecture'
import type { VehiculeAuReelEnBase } from '../../lib/vehiculesAuReelVue'
import { SORTIES_ABSENTES } from '../../lib/sortieDImmobilisation'

// LE VÉHICULE AUX FRAIS RÉELS DANS LA CARTE VÉHICULES (conception 65, § 8, point 3) : drapeau baissé, rien ne s'affiche ni ne se lit ;
// levé, « Chargement… » avant le retour, aucun geste sur une lecture ratée ni sur une année au barème ou figée, le refus dit avant le
// clic, la confirmation qui nomme, un envoi pour deux clics dans le même `act`, la version lue retenue par la modification et la
// ligne rendue nulle dite, le retrait qui lit la ligne retirée.

const faux = vi.hoisted(() => ({
  lecture: null as LectureDeLaSectionDesVehicules | null,
  lectures: 0,
  annee: 2026 as number | null,
  validees: [] as number[],
  ecritures: [] as { geste: string; valeurs?: unknown; filtres: [string, unknown][] }[],
  retenir: [] as (() => void)[],
  reponse: { data: { id: 'v1' } as unknown, error: null as unknown },
}))

vi.mock('../../lib/vehiculesAuReelLecture', () => ({
  lireLesVehiculesAuReel: () => { faux.lectures++; return faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {}) },
}))
vi.mock('../../context/AnneeContext', () => ({ useAnnee: () => ({ annee: faux.annee, setAnnee: () => {} }) }))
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
  faux.lecture = null; faux.lectures = 0; faux.annee = 2026; faux.validees = []; faux.ecritures = []; faux.retenir = []
  faux.reponse = { data: { id: 'v1' }, error: null }
  vi.restoreAllMocks()
})

const bien = { id: 'b1', libelle: 'Voiture du cabinet', valeur: 30000, date_acquisition: '2025-01-01', date_mise_en_service: null,
  duree_annees: 5, cumul_repris: null, cumul_repris_au: null }
const ligne: VehiculeAuReelEnBase = {
  id: 'v1', dossier_id: 'd1', annee: 2026, immobilisation_id: 'b1', libelle: null, genre: 'voiture_particuliere', norme_co2: 'wltp',
  co2: 130, premiere_mise_en_circulation: '2024-06-01', part_pro_numerateur: 70, part_pro_denominateur: 100,
  loyer_non_deductible: null, loyers_de_l_annee: null, location_debut: null, location_fin: null, modifiee_le: '2026-02-01T10:00:00+00:00',
}
const lus = (lignes: VehiculeAuReelEnBase[] = []): LectureDeLaSectionDesVehicules =>
  ({ dossierId: 'd1', etat: 'lus', lignes, biens: [bien], sorties: new Map(), sortiesDuRegistre: SORTIES_ABSENTES })
let surLAnneeAuReel = vi.fn<(auReel: boolean | null) => void>()
const monter = (prevus = true, auBareme: boolean | null = false) => {
  surLAnneeAuReel = vi.fn<(auReel: boolean | null) => void>()
  return render(<VehiculesAuReel dossierId="d1" prevus={prevus} auBareme={auBareme} surLAnneeAuReel={surLAnneeAuReel} />)
}
const champ = (nom: string) => screen.getByLabelText(nom, { exact: false }) as HTMLInputElement

function remplirUnBien() {
  fireEvent.change(champ('Bien du registre'), { target: { value: 'b1' } })
  fireEvent.change(champ('Norme du CO2'), { target: { value: 'wltp' } })
  fireEvent.change(champ('CO2 (g/km)'), { target: { value: '130' } })
  fireEvent.change(champ('Première mise en circulation'), { target: { value: '2024-06-01' } })
  fireEvent.change(champ('Part professionnelle : kilomètres'), { target: { value: '70' } })
  fireEvent.change(champ('sur (kilomètres'), { target: { value: '100' } })
}

describe('le véhicule aux frais réels dans la carte Véhicules', () => {
  it('drapeau baissé : rien ne s’affiche ni ne se lit', () => {
    faux.lecture = lus()
    const { container } = monter(false)
    expect(container.innerHTML).toBe('')
    expect(faux.lectures).toBe(0)
  })

  it('la carte passe le drapeau de la migration, et le cadre 7 lu en entier', () => {
    const carte = readFileSync(resolve(__dirname, 'VehiculesCard.tsx'), 'utf8')
    expect(carte).toMatch(/<VehiculesAuReel dossierId=\{dossierId\} prevus=\{VEHICULES_AU_REEL_PREVUS\}/)
    expect(carte).toContain('auBareme={chargement || vehiculesIncomplets !== null ? null : vehiculesDeLExercice.some((v) => v.km_professionnel > 0)}')
  })

  it('levé : « Chargement… » avant le retour, aucun bouton', () => {
    monter()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('une lecture ratée : dite, aucun geste', async () => {
    faux.lecture = { dossierId: 'd1', etat: 'illisibles', motif: 'refus' }
    monter()
    await screen.findByText(/Les véhicules aux frais réels/)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByLabelText('Bien du registre', { exact: false })).toBeNull()
  })

  it('une année au barème, ou figée, le dit et n’offre rien ; toutes années : choisir un exercice', async () => {
    faux.lecture = lus([ligne])
    const { unmount } = monter(true, true)
    expect(await screen.findByText(REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL.anneeAuBareme)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    unmount()
    faux.validees = [2026]
    const fige = monter()
    expect(await screen.findByText("L'exercice 2026 est validé : ses véhicules aux frais réels ne changent plus.")).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    fige.unmount()
    faux.annee = null
    monter()
    expect(screen.getByText(/Choisissez un exercice/)).toBeTruthy()
  })

  it('un bien du registre se nomme avec sa date d’acquisition en date civile française (banc, 04/12/2026)', async () => {
    faux.lecture = lus()
    monter()
    expect(await screen.findByRole('option', { name: 'Voiture du cabinet (acquis le 01/01/2025)' })).toBeTruthy()
    expect(screen.queryByText(/2025-01-01/)).toBeNull()
    // Branché dans la 2035 (VEH2035), l'écran le dit : la phrase d'avant (« rien n'entre encore dans la 2035 ») est partie (banc, 18/12/2026).
    expect(screen.getByText(/s’ajoute à la case CC de la 2035/)).toBeTruthy()
    expect(screen.queryByText(/n’entre encore dans la 2035/)).toBeNull()
    // Chaque champ de la rangée part d'une base de 200 px : une liste ne tombe plus à une lettre (banc, 18/12/2026).
    const champ = screen.getByRole('option', { name: 'Voiture du cabinet (acquis le 01/01/2025)' }).closest('label') as HTMLElement
    expect(champ.style.flex).toBe('1 1 200px')
  })

  it('poser : le refus avant le clic, la confirmation qui nomme, un envoi pour deux clics, la relecture', async () => {
    faux.lecture = lus()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const poser = await screen.findByRole('button', { name: 'Poser aux frais réels' }) as HTMLButtonElement
    expect(poser.disabled).toBe(true)
    remplirUnBien()
    fireEvent.change(champ('Part professionnelle : kilomètres'), { target: { value: '120' } })
    expect(screen.getByText('La part professionnelle est plus que rien et au plus le tout.')).toBeTruthy()
    expect(poser.disabled).toBe(true)
    fireEvent.change(champ('Part professionnelle : kilomètres'), { target: { value: '70' } })
    expect(poser.disabled).toBe(false)
    act(() => { fireEvent.click(poser); fireEvent.click(poser) })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toContain('Poser « Voiture du cabinet » (bien du registre) aux frais réels pour 2026')
    expect(faux.ecritures).toHaveLength(1)
    expect(faux.ecritures[0]).toMatchObject({ geste: 'insert', valeurs: { dossier_id: 'd1', annee: 2026, immobilisation_id: 'b1',
      part_pro_numerateur: 70, part_pro_denominateur: 100, co2: 130, norme_co2: 'wltp' } })
    const lecturesAvant = faux.lectures
    await act(async () => { faux.retenir.forEach((r) => r()) })
    await waitFor(() => expect(faux.lectures).toBe(lecturesAvant + 1))
    expect(await screen.findByRole('status')).toBeTruthy()
  })

  it('modifier retient la version lue ; une ligne rendue nulle se dit', async () => {
    faux.lecture = lus([ligne])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }))
    fireEvent.change(champ('Part professionnelle : kilomètres'), { target: { value: '60' } })
    faux.reponse = { data: null, error: null }
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les changements' }))
    expect(faux.ecritures[0]).toMatchObject({ geste: 'update', filtres: [['id', 'v1'], ['modifiee_le', ligne.modifiee_le]] })
    expect(faux.ecritures[0].valeurs).not.toHaveProperty('immobilisation_id')
    expect(faux.ecritures[0].valeurs).toMatchObject({ part_pro_numerateur: 60 })
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect((await screen.findByRole('alert')).textContent).toContain('la ligne a changé depuis, ou la base l’a refusé')
    // « Annuler » abandonne la modification, et le refus qui la concernait avec elle (relecture adverse de la Clôture, 12/12/2026).
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('retirer : la confirmation qui nomme, la version retenue, un envoi pour deux clics, une ligne non rendue dite', async () => {
    faux.lecture = lus([ligne])
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const retirer = await screen.findByRole('button', { name: 'Retirer' })
    faux.reponse = { data: null, error: null }
    act(() => { fireEvent.click(retirer); fireEvent.click(retirer) })
    expect(confirmer.mock.calls[0][0]).toContain('Retirer « Voiture du cabinet » (bien du registre) des frais réels de 2026')
    expect(faux.ecritures).toHaveLength(1)
    expect(faux.ecritures[0]).toMatchObject({ geste: 'delete', filtres: [['id', 'v1'], ['modifiee_le', ligne.modifiee_le]] })
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect((await screen.findByRole('alert')).textContent).toContain('déjà retirée')
  })

  // Relecture adverse de la Clôture (12/12/2026) : « Le véhicule n’est pas retiré : … a peut-être abouti » se contredisait.
  it('retirer parti sans réponse : « peut-être retiré », jamais « n’est pas retiré », et la section se relit', async () => {
    faux.lecture = lus([ligne])
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const retirer = await screen.findByRole('button', { name: 'Retirer' })
    const avant = faux.lectures
    faux.reponse = { data: null, error: { message: 'NetworkError when attempting to fetch resource.' } }
    fireEvent.click(retirer)
    await act(async () => { faux.retenir.forEach((r) => r()) })
    const alerte = await screen.findByRole('alert')
    expect(alerte.textContent).toMatch(/le véhicule est peut-être retiré/)
    expect(alerte.textContent).not.toMatch(/n’est pas retiré|NetworkError/)
    expect(faux.lectures).toBe(avant + 1)
  })

  // Relecture adverse du 12/12/2026 : la carte n'apprenait pas qu'un véhicule de l'exercice était aux frais réels, et offrait les
  // kilomètres du cadre 7 que la base refuse alors. La section le lui dit, lue en entier seulement.
  it('dit à la carte si l’exercice tient un véhicule aux frais réels, et rien tant que la lecture n’est pas revenue', async () => {
    monter()
    expect(surLAnneeAuReel).toHaveBeenLastCalledWith(null)
    cleanup()
    faux.lecture = lus([ligne])
    monter()
    await waitFor(() => expect(surLAnneeAuReel).toHaveBeenLastCalledWith(true))
    cleanup()
    faux.lecture = lus([{ ...ligne, annee: 2025 }])
    monter()
    await waitFor(() => expect(surLAnneeAuReel).toHaveBeenLastCalledWith(false))
    cleanup()
    faux.lecture = { dossierId: 'd1', etat: 'illisibles', motif: 'refusée' }
    monter()
    await screen.findByText(/Les véhicules aux frais réels/)
    expect(surLAnneeAuReel).not.toHaveBeenCalledWith(true)
    expect(surLAnneeAuReel).not.toHaveBeenCalledWith(false)
  })

  it('les loyers d’une location se lisent par la règle commune des nombres : « 12 50 » retenu avant le clic, « 1 234,56 » part', async () => {
    faux.lecture = lus()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    fireEvent.change(await screen.findByLabelText('Véhicule', { exact: true }), { target: { value: 'location' } })
    fireEvent.change(champ('Libellé de la location'), { target: { value: 'LLD fictive' } })
    fireEvent.change(champ('Norme du CO2'), { target: { value: 'wltp' } })
    fireEvent.change(champ('CO2 (g/km)'), { target: { value: '130' } })
    fireEvent.change(champ('Première mise en circulation'), { target: { value: '2024-06-01' } })
    fireEvent.change(champ('Part professionnelle : kilomètres'), { target: { value: '70' } })
    fireEvent.change(champ('sur (kilomètres'), { target: { value: '100' } })
    fireEvent.change(champ('Début de la location'), { target: { value: '2026-01-01' } })
    const poser = screen.getByRole('button', { name: 'Poser aux frais réels' }) as HTMLButtonElement
    const loyers = screen.getAllByRole('textbox').find((e) => e.closest('label')?.textContent?.startsWith('Loyers')) as HTMLInputElement
    fireEvent.change(loyers, { target: { value: '12 50' } })
    expect(screen.getByText('Les loyers de l’année sont un montant positif en euros, au centime.')).toBeTruthy()
    expect(poser.disabled).toBe(true)
    fireEvent.change(loyers, { target: { value: '1 234,56' } })
    expect(poser.disabled).toBe(false)
    act(() => { fireEvent.click(poser) })
    expect(faux.ecritures[0]).toMatchObject({ geste: 'insert', valeurs: { libelle: 'LLD fictive', loyers_de_l_annee: 1234.56 } })
  })

  it('le libellé d’une location dit de n’y mettre ni nom ni immatriculation', async () => {
    faux.lecture = lus()
    monter()
    fireEvent.change(await screen.findByLabelText('Véhicule', { exact: true }), { target: { value: 'location' } })
    expect(screen.getByText(/n’y mettez ni le nom d’une personne ni une immatriculation/)).toBeTruthy()
  })
})
