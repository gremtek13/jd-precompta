import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ReceptionDesDossiers from './ReceptionDesDossiers'
import type { LectureRevenue } from '../lib/etatFactureElectroniqueLecture'
import {
  BOUTON_CALCULER_LES_SUIVANTS, BOUTON_EXPORTER, BOUTON_RELIRE_LES_ILLISIBLES, LIBELLES_DES_ETATS, TITRE_DE_LA_RECEPTION, compteDesNonCalcules,
  phraseDuProchainLot,
} from '../lib/receptionDesDossiers'
import { ETAT_NEUF, etatFictif } from '../test/etatFactureElectronique'

// LA CARTE « FACTURE ÉLECTRONIQUE : OÙ EN SONT VOS DOSSIERS », À L'ÉCRAN. Ce que le module ne voit pas : rien sans clé, drapeau
// baissé, ni avant les lectures (un squelette, aucun état ni décompte) ; au plus le plafond lu à l'ouverture, « Calculer les
// suivants » sous un verrou (deux clics dans le même `act`, un seul lot) ; une lecture refusée dite, le décompte tu ; chaque ligne
// mène à l'onglet du geste ; l'export de la liste entière. Les lectures sont doublées et RETENUES. Données FICTIVES.
const faux = vi.hoisted(() => ({
  offerte: true,
  plafond: 10,
  demandes: [] as string[],
  attentes: [] as { id: string; rendre: (l: unknown) => void }[],
  exports: [] as { nom: string; contenu: string }[],
}))

vi.mock('../lib/receptionDesDossiers', async (original) => {
  const vrai = await original<typeof import('../lib/receptionDesDossiers')>()
  return {
    ...vrai,
    get RECEPTION_DES_DOSSIERS_OFFERTE() { return faux.offerte },
    get PLAFOND_DE_LA_RECEPTION() { return faux.plafond },
  }
})

vi.mock('../lib/etatFactureElectroniqueLecture', () => ({
  lireLEtatDuDossier: (id: string) => {
    faux.demandes.push(id)
    return new Promise((rendre) => { faux.attentes.push({ id, rendre }) })
  },
}))

vi.mock('../lib/telechargement', async (original) => ({
  ...await original<typeof import('../lib/telechargement')>(),
  telechargerLeTexte: (nom: string, contenu: string) => { faux.exports.push({ nom, contenu }) },
}))

const PRET: LectureRevenue = { etat: 'lue', lu: etatFictif() }
const RIEN: LectureRevenue = { etat: 'lue', lu: ETAT_NEUF }
const SANS_ADRESSE: LectureRevenue = { etat: 'lue', lu: etatFictif({ adresse: null }) }

/** Rend chaque lecture en attente, d'après son dossier. */
async function rendre(par: (id: string) => LectureRevenue) {
  const attentes = faux.attentes.splice(0)
  await act(async () => {
    for (const a of attentes) a.rendre(par(a.id))
    await Promise.resolve()
  })
  // Le réservoir libère les places l'une après l'autre : les lectures suivantes partent à leur tour.
  if (faux.attentes.length > 0) await rendre(par)
}

const dossiers = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `d${i + 1}`, nom: `Dossier ${String(i + 1).padStart(2, '0')}` }))

function monter(liste = dossiers(3), cle: string | null = 'u-chef') {
  return render(
    <MemoryRouter>
      <div className="bento"><ReceptionDesDossiers dossiers={liste} dossiersDuCabinet={new Set(['d3'])} cle={cle} /></div>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  faux.offerte = true
  faux.plafond = 10
  faux.demandes = []
  faux.attentes = []
  faux.exports = []
})

describe('la carte de la réception des dossiers', () => {
  it('drapeau baissé, ou sans clé : rien, et rien de lu', async () => {
    faux.offerte = false
    const baisse = monter()
    await act(async () => {})
    expect(baisse.container.textContent).toBe('')
    baisse.unmount()
    faux.offerte = true
    const sansCle = monter(dossiers(3), null)
    await act(async () => {})
    expect(sansCle.container.textContent).toBe('')
    expect(faux.demandes).toEqual([])
  })

  it('rien avant les lectures, puis le décompte et les lignes, ceux qui demandent un geste d’abord', async () => {
    const { container } = monter()
    await act(async () => {})
    expect(screen.getByText(TITRE_DE_LA_RECEPTION)).toBeTruthy()
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
    for (const libelle of Object.values(LIBELLES_DES_ETATS)) expect(container.textContent).not.toContain(libelle)
    expect(container.textContent).not.toMatch(/prêts? à recevoir ;|décompte/)

    await rendre((id) => (id === 'd1' ? PRET : id === 'd2' ? RIEN : SANS_ADRESSE))
    expect(container.querySelector('[aria-busy="true"]')).toBeNull()
    expect(container.textContent).toContain('1 sur 3 dossiers est prêt à recevoir ; 2 dossiers demandent un geste.')
    const liens = screen.getAllByRole('link')
    expect(liens.map((l) => l.getAttribute('href'))).toEqual(['/dossiers/d2/pieces', '/dossiers/d3/pieces', '/dossiers/d1/checklist'])
    expect(liens[0].textContent).toContain(LIBELLES_DES_ETATS.rien)
    expect(liens[1].textContent).toContain('Mon cabinet')
    expect(screen.queryByRole('button', { name: BOUTON_CALCULER_LES_SUIVANTS })).toBeNull()
  })

  it('une lecture refusée se dit sur sa ligne, son motif en infobulle, et tait le décompte', async () => {
    const { container } = monter()
    await act(async () => {})
    await rendre((id) => (id === 'd2' ? { etat: 'refusee', motif: 'Accès refusé à ce dossier.' } : PRET))
    expect(container.textContent).toContain('Le décompte ne se dit pas : 1 dossier dont l’état n’a pas pu être lu.')
    expect(container.textContent).not.toContain('sur 3 dossiers')
    const illisible = screen.getByText(LIBELLES_DES_ETATS.illisible)
    expect(illisible.getAttribute('title')).toBe('Accès refusé à ce dossier.')
  })

  it('au plus le plafond à l’ouverture ; « Calculer les suivants » lit le lot suivant une fois pour deux clics', async () => {
    faux.plafond = 2
    const { container } = monter(dossiers(5))
    await act(async () => {})
    expect(faux.demandes).toEqual(['d1', 'd2'])
    await rendre(() => PRET)
    expect(container.textContent).toContain(compteDesNonCalcules(3))
    expect(container.textContent).toContain(phraseDuProchainLot(3, 2))
    expect(container.textContent).toContain('Le décompte ne se dit pas : 3 dossiers pas encore calculés.')

    const bouton = screen.getByRole('button', { name: BOUTON_CALCULER_LES_SUIVANTS })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(faux.demandes).toEqual(['d1', 'd2', 'd3', 'd4'])
    expect(container.textContent).toContain(LIBELLES_DES_ETATS.en_cours)
    expect(screen.getByRole('button', { name: BOUTON_EXPORTER }).hasAttribute('disabled')).toBe(true)
    await rendre(() => RIEN)
    expect(container.textContent).toContain(compteDesNonCalcules(1))

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: BOUTON_CALCULER_LES_SUIVANTS })) })
    await rendre(() => SANS_ADRESSE)
    expect(faux.demandes).toEqual(['d1', 'd2', 'd3', 'd4', 'd5'])
    expect(screen.queryByRole('button', { name: BOUTON_CALCULER_LES_SUIVANTS })).toBeNull()
    expect(container.textContent).toContain('2 sur 5 dossiers sont prêts à recevoir ; 3 dossiers demandent un geste.')
  })

  // À 250 dossiers, la carte montrait 240 lignes grises « Non calculé » (la relecture du 12/12/2026) : ils se replient sous une ligne
  // qui les compte, sans rien dire de leur état ; seuls les dossiers lus sont listés, et chacun reste un lien.
  it('les dossiers non calculés se replient sous une ligne de compte ; les calculés restent listés', async () => {
    const { container } = monter(dossiers(25))
    await act(async () => {})
    await rendre((id) => (id === 'd1' ? RIEN : PRET))
    const liens = screen.getAllByRole('link')
    expect(liens).toHaveLength(10)
    expect(liens.map((l) => l.getAttribute('href'))[0]).toBe('/dossiers/d1/pieces')
    expect(container.textContent).not.toContain(LIBELLES_DES_ETATS.non_calcule)
    const repli = container.querySelector('.reception-non-calcules')
    expect(repli?.textContent).toContain('15 dossiers non calculés')
    expect(repli?.textContent).toContain('« Calculer les suivants » en lit 10 de plus.')
    // Aucun décompte ne s'affirme : quinze dossiers ne sont pas lus.
    expect(container.textContent).toContain('Le décompte ne se dit pas : 15 dossiers pas encore calculés.')
    expect(container.textContent).not.toMatch(/sur 25 dossiers|Les 25 dossiers/)

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: BOUTON_CALCULER_LES_SUIVANTS })) })
    // Le lot parti se liste « Lecture en cours » ; le compte n'en garde que cinq.
    expect(screen.getAllByText(LIBELLES_DES_ETATS.en_cours)).toHaveLength(10)
    expect(container.querySelector('.reception-non-calcules')?.textContent).toContain('5 dossiers non calculés')
    await rendre(() => PRET)
    expect(screen.getAllByRole('link')).toHaveLength(20)
    expect(container.querySelector('.reception-non-calcules')?.textContent).toContain('5 dossiers non calculés')
  })

  it('l’export porte la liste entière, les non calculés compris', async () => {
    faux.plafond = 1
    monter()
    await act(async () => {})
    await rendre(() => RIEN)
    fireEvent.click(screen.getByRole('button', { name: BOUTON_EXPORTER }))
    expect(faux.exports).toHaveLength(1)
    expect(faux.exports[0].nom).toMatch(/^reception-des-dossiers-\d{4}-\d{2}-\d{2}\.csv$/)
    expect(faux.exports[0].contenu.slice(1).split('\r\n')).toEqual([
      'Dossier;État de la réception;Précision',
      `Dossier 01;${LIBELLES_DES_ETATS.rien};`,
      `Dossier 02;${LIBELLES_DES_ETATS.non_calcule};`,
      `Dossier 03;${LIBELLES_DES_ETATS.non_calcule};`,
    ])
  })

  it('une liste relue autrement relit ; la réponse d’une liste quittée ne s’inscrit pas', async () => {
    const vue = monter(dossiers(2))
    await act(async () => {})
    const anciennes = faux.attentes.splice(0)
    vue.rerender(
      <MemoryRouter>
        <div className="bento"><ReceptionDesDossiers dossiers={dossiers(3)} dossiersDuCabinet={new Set()} cle="u-chef" /></div>
      </MemoryRouter>,
    )
    await act(async () => {})
    expect(faux.demandes).toEqual(['d1', 'd2', 'd1', 'd2', 'd3'])
    await act(async () => { for (const a of anciennes) a.rendre(RIEN); await Promise.resolve() })
    expect(vue.container.querySelector('[aria-busy="true"]')).not.toBeNull()
    await rendre(() => PRET)
    expect(vue.container.textContent).toContain('Les 3 dossiers suivis sont prêts à recevoir.')
  })

  it('FE-ILLISIBLES-Q1 : « Relire les illisibles » relit les seules lectures ratées, une fois pour deux clics, et le décompte revient', async () => {
    const { container } = monter()
    await act(async () => {})
    await rendre((id) => (id === 'd2' ? { etat: 'refusee', motif: 'Accès refusé à ce dossier.' } : PRET))
    expect(faux.demandes).toEqual(['d1', 'd2', 'd3'])
    const bouton = screen.getByRole('button', { name: BOUTON_RELIRE_LES_ILLISIBLES })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(faux.demandes).toEqual(['d1', 'd2', 'd3', 'd2'])
    expect(container.textContent).toContain(LIBELLES_DES_ETATS.en_cours)
    // Le dossier relu est « Lecture en cours » : plus d'illisible, plus de bouton tant que le lot vole.
    expect(screen.queryByRole('button', { name: BOUTON_RELIRE_LES_ILLISIBLES })).toBeNull()
    await rendre(() => PRET)
    expect(container.textContent).toContain('Les 3 dossiers suivis sont prêts à recevoir.')
    expect(screen.queryByRole('button', { name: BOUTON_RELIRE_LES_ILLISIBLES })).toBeNull()
  })

  it('FE-ILLISIBLES-Q1 : sans dossier illisible, aucun bouton', async () => {
    monter()
    await act(async () => {})
    await rendre(() => PRET)
    expect(screen.queryByRole('button', { name: BOUTON_RELIRE_LES_ILLISIBLES })).toBeNull()
  })
})
