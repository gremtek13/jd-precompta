import { useEffect, useState } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/ecrans'
import { motsDuRefus } from '../../lib/departDuClient'
import type { LectureDuDepart } from '../../lib/departDuClientLecture'
import DepartDuClientCard from './DepartDuClientCard'
import { COUPURE_AVANT_LA_REPONSE } from '../../lib/coupureDuReseau'

// LA CARTE DU DÉPART D'UN CLIENT (ligne 44, INAL5). Les deux états du drapeau : baissé, la carte ne rend rien ; levé, elle
// offre les deux voies, dit pour chacune ce qu'elle fait et ce qui manque (les paquets non téléchargés, nommés), dit le refus
// de la pose AVANT le clic aux mots de la fonction, nomme le dossier, le terme et la suppression retenue dans une fenêtre de
// l'application (jamais `window.confirm`), passe la fonction de la base seule sous un verrou (deux clics du même `act` : un
// appel), et fait relire. Données FICTIVES.

const etat = vi.hoisted(() => ({
  leve: true, chef: true, appels: [] as string[], issue: { ok: true } as { ok: true } | { ok: false; message: string },
  attente: null as null | Promise<void>,
}))

vi.mock('../../lib/departDuClient', async (original) => {
  const reel = await original<typeof import('../../lib/departDuClient')>()
  return { ...reel, get DEPART_DU_CLIENT_PREVU() { return etat.leve } }
})
vi.mock('../../lib/departDuClientLecture', () => ({
  conserverLeDossier: async (d: string) => { etat.appels.push(`poser:${d}`); if (etat.attente) await etat.attente; return etat.issue },
  leverLaConservation: async (d: string) => { etat.appels.push(`lever:${d}`); return etat.issue },
}))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ estChef: etat.chef }) }))
vi.mock('../../lib/format', async (original) => {
  const reel = await original<typeof import('../../lib/format')>()
  return { ...reel, aujourdHuiAParis: () => '2027-03-01' }
})

const D = 'd0000000-0000-4000-8000-000000000001'
const lue = (p: Partial<Extract<LectureDuDepart, { etat: 'lue' }>> = {}): LectureDuDepart => ({
  etat: 'lue', dossierId: D,
  exercices: [{ annee: 2025, empreinte: 'e2025' }, { annee: 2026, empreinte: 'e2026' }],
  paquets: [{ annee: 2025, empreinte_exercice: 'e2025', telecharge_le: '2027-02-01T10:00:00Z' }],
  conservation: null, accesClient: 0, ...p,
})

let relectures = 0
const monter = (lecture: LectureDuDepart | null) => render(
  <DepartDuClientCard dossierId={D} dossierNom="Dossier fictif" lecture={lecture} onDepartEcrit={() => { relectures += 1 }} />,
)

beforeEach(() => { etat.leve = true; etat.chef = true; etat.appels = []; etat.issue = { ok: true }; etat.attente = null; relectures = 0 })
afterEach(() => { vi.restoreAllMocks() })

describe('la carte du départ d’un client', () => {
  it('baissé : rien', () => {
    etat.leve = false
    const { container } = monter(lue())
    expect(container.innerHTML).toBe('')
  })

  it('pas revenue : « Chargement… » ; illisible : le motif ; aucun geste', () => {
    monter(null)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('illisible : le motif, aucun geste', () => {
    monter({ etat: 'illisible', dossierId: D, motif: 'accès refusé' })
    expect(screen.getByRole('alert').textContent).toContain('accès refusé')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('les deux voies : le paquet qui manque, nommé ; le terme que la conservation prendrait', () => {
    monter(lue())
    expect(screen.getByTestId('voie-remise').textContent).toContain('Il manque le paquet de l’exercice 2026')
    expect(screen.getByTestId('voie-conservation').textContent).toContain('conservé jusqu’au 31/12/2036')
  })

  it('conservé, tous les paquets téléchargés : la remise ne dit pas la suppression possible (depart-du-client#1)', () => {
    monter(lue({
      paquets: [
        { annee: 2025, empreinte_exercice: 'e2025', telecharge_le: '2027-02-01T10:00:00Z' },
        { annee: 2026, empreinte_exercice: 'e2026', telecharge_le: '2027-02-01T10:00:00Z' },
      ],
      conservation: { jusqu_au: '2036-12-31', dernier_exercice: 2026, posee_le: '2027-02-01T10:00:00Z' },
    }))
    const remise = screen.getByTestId('voie-remise').textContent
    expect(remise).not.toContain('la suppression est possible')
    expect(remise).toContain('conservé jusqu’au 31/12/2036 : il ne se supprime pas avant')
  })

  it('un accès client : le refus de la pose se dit avant le clic, le bouton fermé', () => {
    monter(lue({ accesClient: 1 }))
    expect(screen.getByText(motsDuRefus('accesClient', 1))).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Conserver le dossier dix ans' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('la pose : une fenêtre nomme le dossier, le terme et la suppression retenue ; deux clics, un appel ; la carte fait relire', async () => {
    const confirmer = vi.spyOn(window, 'confirm')
    let liberer = () => {}
    etat.attente = new Promise<void>((r) => { liberer = r })
    monter(lue())
    const bouton = screen.getByRole('button', { name: 'Conserver le dossier dix ans' })
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    // Rien n'est parti à l'ouverture : la fenêtre seule.
    expect(etat.appels).toEqual([])
    const fenetre = screen.getByRole('dialog', { name: 'Conserver « Dossier fictif » dix ans' })
    expect(fenetre.getAttribute('aria-modal')).toBe('true')
    expect(fenetre.textContent).toContain('Conserver « Dossier fictif » jusqu’au 31/12/2036')
    expect(fenetre.textContent).toContain('ne se supprimera pas avant cette date')
    const confirmation = within(fenetre).getByRole('button', { name: 'Conserver jusqu’au 31/12/2036' })
    await act(async () => { fireEvent.click(confirmation); fireEvent.click(confirmation) })
    // Pendant l'écriture, la fenêtre reste et ne se ferme pas.
    expect(within(fenetre).getByRole('button', { name: 'Annuler' }).hasAttribute('disabled')).toBe(true)
    await act(async () => { liberer() })
    expect(etat.appels).toEqual([`poser:${D}`])
    expect(relectures).toBe(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Le dossier est conservé ✓')).toBeTruthy()
    expect(confirmer).not.toHaveBeenCalled()
  })

  it('« Annuler » et Échap ferment la fenêtre sans rien écrire', () => {
    monter(lue())
    fireEvent.click(screen.getByRole('button', { name: 'Conserver le dossier dix ans' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Conserver le dossier dix ans' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(etat.appels).toEqual([])
    expect(relectures).toBe(0)
  })

  // Banc des gestes, 04/12/2026 : la pose remplace son bouton par « Lever la conservation » ; le focus retombait au document.
  it('le geste fini, le focus perdu se rend au message qui dit son issue', async () => {
    monter(lue())
    fireEvent.click(screen.getByRole('button', { name: 'Conserver le dossier dix ans' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Conserver jusqu’au 31/12/2036' })) })
    expect(document.activeElement).toBe(screen.getByText('Le dossier est conservé ✓'))
  })

  // Relecture adverse du 04/12/2026 : dans le vrai parcours, l'onglet relit le départ après le geste (`useDepartDuDossier`, clé
  // par relecture) — la lecture repasse par `null` au moment où le focus se rend. Le message rendu sous la lecture seule
  // manquait alors, et le focus allait au titre. Ici, la carte est relue COMME par InformationsTab, la seconde lecture tenue.
  it('relue comme par l’onglet (la lecture repasse par `null`), le focus se rend encore au message, qui reste', async () => {
    let revenir: (l: LectureDuDepart) => void = () => {}
    const conservee = lue({ conservation: { jusqu_au: '2036-12-31', dernier_exercice: 2026, posee_le: '2027-03-01T10:00:00Z' } })
    function CommeLOnglet() {
      const [relecture, setRelecture] = useState(0)
      const [lu, setLu] = useState<{ cle: number; lecture: LectureDuDepart } | null>(null)
      useEffect(() => {
        let annule = false
        const promesse = relecture === 0 ? Promise.resolve(lue()) : new Promise<LectureDuDepart>((ok) => { revenir = ok })
        void promesse.then((lecture) => { if (!annule) setLu({ cle: relecture, lecture }) })
        return () => { annule = true }
      }, [relecture])
      return (
        <DepartDuClientCard
          dossierId={D} dossierNom="Dossier fictif" lecture={lu?.cle === relecture ? lu.lecture : null}
          onDepartEcrit={() => { setRelecture((n) => n + 1) }}
        />
      )
    }
    render(<CommeLOnglet />)
    fireEvent.click(await screen.findByRole('button', { name: 'Conserver le dossier dix ans' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Conserver jusqu’au 31/12/2036' })) })
    // La relecture n'est pas revenue : « Chargement… », et le message déjà là, qui a reçu le focus.
    await act(async () => { await new Promise((ok) => setTimeout(ok, 0)) })
    expect(screen.getByText('Chargement…')).toBeTruthy()
    const message = screen.getByText('Le dossier est conservé ✓')
    expect(document.activeElement).toBe(message)
    await act(async () => { revenir(conservee) })
    expect(screen.getByRole('button', { name: 'Lever la conservation' })).toBeTruthy()
    expect(document.activeElement).toBe(message)
    expect(message.isConnected).toBe(true)
  })

  it('conservé : la levée seule est offerte, sa fenêtre nomme le terme qui tombe ; un refus de la base se dit', async () => {
    etat.issue = { ok: false, message: 'refus fictif' }
    monter(lue({ conservation: { jusqu_au: '2036-12-31', dernier_exercice: 2026, posee_le: '2027-02-01T10:00:00Z' } }))
    expect(screen.queryByRole('button', { name: 'Conserver le dossier dix ans' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Lever la conservation' }))
    const fenetre = screen.getByRole('dialog', { name: 'Lever la conservation de « Dossier fictif »' })
    expect(fenetre.textContent).toContain('posée jusqu’au 31/12/2036')
    await act(async () => { fireEvent.click(within(fenetre).getByRole('button', { name: 'Confirmer la levée' })) })
    expect(etat.appels).toEqual([`lever:${D}`])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('refus fictif')
  })

  // RELECTURE ADVERSE DU 12/12/2026 (créer un dossier et le régler) : la réponse perdue se disait « Rien n’a changé : La connexion
  // à internet s’est coupée avant la réponse : … a peut-être abouti » — l'issue inconnue, affirmée nulle.
  it('une connexion coupée ne dit pas « Rien n’a changé » : l’issue est inconnue', async () => {
    etat.issue = { ok: false, message: COUPURE_AVANT_LA_REPONSE }
    monter(lue({ conservation: { jusqu_au: '2036-12-31', dernier_exercice: 2026, posee_le: '2027-02-01T10:00:00Z' } }))
    fireEvent.click(screen.getByRole('button', { name: 'Lever la conservation' }))
    const fenetre = screen.getByRole('dialog', { name: 'Lever la conservation de « Dossier fictif »' })
    await act(async () => { fireEvent.click(within(fenetre).getByRole('button', { name: 'Confirmer la levée' })) })
    // La carte passe ses phrases par `typo` (espaces insécables) : comparées espaces ramenées à l'espace simple.
    expect(screen.getByRole('alert').textContent?.replace(/\s/g, ' ')).toBe(COUPURE_AVANT_LA_REPONSE.replace(/\s/g, ' '))
  })

  it('un membre qui n’est pas chef : aucun geste', () => {
    etat.chef = false
    monter(lue())
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('Seul un comptable en chef conserve un dossier ou lève sa conservation.')).toBeTruthy()
  })
})
