import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/ecrans'
import type { EtatDeLImport, FichierLu, LectureDeLImport } from '../../lib/importDesFacturesVue'
import type { FactureRepriseLue } from '../../lib/lectureDesFacturesReprises'

// L'ÉCRAN D'IMPORT DES FACTURES REPRISES (ligne 51.5, A8d2b) : ce qu'aucun calcul pur ne voit — le drapeau (baissé, rien
// n'est lu ni rendu : l'onglet d'hier ; levé, la section lit), « Chargement… » avant la lecture, aucun geste sur une lecture
// illisible, l'aperçu de ce qui part, le refus dit avant le clic, la confirmation qui nomme, le verrou (deux clics du même
// `act`, un seul appel), la relecture après le geste, la date de reprise au chef seul. Données FICTIVES.

const etat = vi.hoisted(() => ({ offert: false, chef: true, originaux: false }))
const appels = vi.hoisted(() => ({ lire: vi.fn(), fichiers: vi.fn(), importer: vi.fn(), retirer: vi.fn(), fixer: vi.fn() }))

vi.mock('../../lib/importDesFacturesVue', async (original) => {
  const reel = await original<typeof import('../../lib/importDesFacturesVue')>()
  return { ...reel, get IMPORT_DES_FACTURES_OFFERT() { return etat.offert } }
})
vi.mock('../../lib/bornesStockage', async (original) => {
  const reel = await original<typeof import('../../lib/bornesStockage')>()
  return { ...reel, get ORIGINAUX_DES_IMPORTS_PREVUS() { return etat.originaux } }
})
vi.mock('../../lib/importDesFacturesLecture', () => ({
  lireLEtatDeLImport: appels.lire, lireLesFichiers: appels.fichiers, importerLeLot: appels.importer,
  retirerLImport: appels.retirer, fixerLaDateDeReprise: appels.fixer,
}))
const apercu = vi.hoisted(() => ({ ouvrir: vi.fn(), telecharger: vi.fn() }))
vi.mock('../../lib/apercu', () => ({
  ouvrirApercu: apercu.ouvrir,
  telechargerDuStockage: apercu.telecharger,
}))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ estChef: etat.chef }) }))

import ImportDesFactures from './ImportDesFactures'

const ETAT: EtatDeLImport = {
  dossierId: 'd1', modeComptable: 'tresorerie', bascule: true, basculeLe: '2026-11-05', repriseLe: '2026-11-01', siren: '123456782',
  numeros: [], validees: [], reprises: [], empreintes: [], lots: [],
}
const lue = (o: Partial<EtatDeLImport> = {}): LectureDeLImport => ({ etat: 'lue', lue: { ...ETAT, ...o } })
const LOT = { id: 'l1', format: 'cii', importe_le: '2026-11-10T10:00:00Z', nombre_factures: 1, factures: [{ facture_id: 'f1', numero: 'FA-1', rang: 1, fichier_chemin: null }] }

const FACTURE: FactureRepriseLue = {
  format: 'cii', numero: 'FA-2025/118', type: 'facture', origine_numero: null, date_emission: '2025-11-20', date_echeance: null,
  tiers_nom: 'Société fictive', tiers_adresse: null, tiers_siren: null, tiers_siret: null, nature_lue: 'services', option_debits_lue: false,
  ht_centimes: 10000, tva_centimes: 2000, ttc_centimes: 12000,
  lignes: [{ designation: 'Conseil', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20, unite: null }],
}
const FICHIER: FichierLu = { cle: 'd1-0', nom: 'fa118.xml', taille: 900, fichier: new File(['<x/>'], 'fa118.xml'), sha256: 'b'.repeat(64), lecture: { lue: FACTURE }, original: null }

beforeEach(() => {
  etat.offert = true
  etat.chef = true
  etat.originaux = false
  for (const f of Object.values(appels)) f.mockReset()
  appels.lire.mockResolvedValue(lue())
  appels.fichiers.mockResolvedValue([FICHIER])
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

const monter = (onChange = vi.fn()) => render(<ImportDesFactures dossierId="d1" onChange={onChange} />)

async function deposer() {
  fireEvent.click(await screen.findByRole('button', { name: 'Reprendre des factures de l’ancien logiciel' }))
  fireEvent.change(screen.getByLabelText('Fichiers des factures'), { target: { files: [FICHIER.fichier] } })
  await screen.findByRole('article', { name: 'Fichier fa118.xml' })
}

describe('le drapeau', () => {
  it('baissé, rien n’est lu ni rendu : l’onglet d’hier', () => {
    etat.offert = false
    const { container } = monter()
    expect(container.innerHTML).toBe('')
    expect(appels.lire).not.toHaveBeenCalled()
  })
  it('levé, « Chargement… » avant la lecture, puis l’état du dossier', async () => {
    let rendre: (l: LectureDeLImport) => void = () => {}
    appels.lire.mockReturnValue(new Promise((r) => { rendre = r }))
    monter()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    await act(async () => rendre(lue()))
    expect(screen.getByText('le 01/11/2026')).toBeTruthy()
  })
})

describe('une lecture illisible', () => {
  it('n’offre aucun geste', async () => {
    appels.lire.mockResolvedValue({ etat: 'illisible', dossierId: 'd1', motif: 'les imports du dossier : lecture incomplète' })
    monter()
    await screen.findByText(/rien ne s’importe ni ne se retire d’ici/)
    expect(screen.queryAllByRole('button')).toEqual([])
  })
})

describe('l’import', () => {
  it('montre ce qui part, dit les choix manquants avant le clic, puis importe une fois sous verrou et relit', async () => {
    const onChange = vi.fn()
    monter(onChange)
    await deposer()
    expect(screen.getByText('FA-2025/118 — CII')).toBeTruthy()
    expect(screen.getByText('Société fictive')).toBeTruthy()
    expect(screen.getByText('TVA 20 %')).toBeTruthy()
    const bouton = screen.getByRole('button', { name: 'Importer 1 document' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    expect(screen.getByText('Le type du client est à choisir.')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Type du client'), { target: { value: 'assujetti' } })
    fireEvent.change(screen.getByLabelText('Transmission'), { target: { value: 'pdf' } })
    // La règle commune des nombres : une espace hors d'un groupe de milliers se refuse avant le clic.
    fireEvent.change(screen.getByLabelText('Encaissé avant la reprise, net des remboursements (€)'), { target: { value: '12 50' } })
    expect(bouton.disabled).toBe(true)
    expect(screen.getByText('L’encaissé avant la reprise est un montant en euros, au centime, positif ou nul.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Encaissé avant la reprise, net des remboursements (€)'), { target: { value: '0' } })
    expect(bouton.disabled).toBe(false)

    let finir: (v: unknown) => void = () => {}
    appels.importer.mockReturnValue(new Promise((r) => { finir = r }))
    appels.lire.mockResolvedValue(lue({ lots: [LOT] }))
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/1 facture de l’ancien logiciel, au format CII : FA-2025\/118.*« Retirer l’import »/))
    await act(async () => finir({ ok: true, message: '1 document repris de l’ancien logiciel.' }))
    expect(appels.importer).toHaveBeenCalledTimes(1)
    expect(appels.importer.mock.calls[0][1].factures[0].facture).toMatchObject({ numero: 'FA-2025/118', type_client: 'assujetti', transmise_par: 'pdf' })
    await screen.findByText('1 document repris de l’ancien logiciel.')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(appels.lire).toHaveBeenCalledTimes(2)
  })

  it('un doublon en base se dit et retient le lot', async () => {
    appels.lire.mockResolvedValue(lue({ numeros: ['FA-2025/118'] }))
    monter()
    await deposer()
    expect(screen.getByText(/est déjà celui d’une facture de ce dossier/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Importer 1 document' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('le refus de la base se dit, rien n’est relu comme fait', async () => {
    monter()
    await deposer()
    fireEvent.change(screen.getByLabelText('Type du client'), { target: { value: 'assujetti' } })
    fireEvent.change(screen.getByLabelText('Transmission'), { target: { value: 'pdf' } })
    fireEvent.change(screen.getByLabelText('Encaissé avant la reprise, net des remboursements (€)'), { target: { value: '0' } })
    appels.importer.mockResolvedValue({ ok: false, erreur: 'Refus fictif de la base.' })
    fireEvent.click(screen.getByRole('button', { name: 'Importer 1 document' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Refus fictif de la base.')
  })
})

describe('le retrait', () => {
  it('se confirme en nommant le lot, une fois sous verrou', async () => {
    appels.lire.mockResolvedValue(lue({ lots: [LOT] }))
    monter()
    const bouton = await screen.findByRole('button', { name: 'Retirer l’import' })
    let finir: (v: unknown) => void = () => {}
    appels.retirer.mockReturnValue(new Promise((r) => { finir = r }))
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    await act(async () => finir({ ok: true, message: 'Import retiré : 1 document quitte le dossier.' }))
    expect(appels.retirer).toHaveBeenCalledTimes(1)
    expect(appels.retirer).toHaveBeenCalledWith('d1', LOT, false, true)
    expect(screen.queryByRole('button', { name: 'Voir l’original' })).toBeNull()
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/import du 10\/11\/2026 : ses 1 document \(FA-1\)/))
  })
  it('la colonne « Importé le » et la confirmation disent le jour de Paris, comme la base (factures-reprises#3)', async () => {
    // 00:30 le 1er janvier à Paris : 23:30 le 31 décembre en UTC.
    const minuit = { ...LOT, importe_le: '2026-12-31T23:30:00+00:00' }
    appels.lire.mockResolvedValue(lue({ lots: [minuit] }))
    monter()
    const bouton = await screen.findByRole('button', { name: 'Retirer l’import' })
    expect(screen.getByText('01/01/2027')).toBeTruthy()
    expect(screen.queryByText('31/12/2026')).toBeNull()
    appels.retirer.mockResolvedValue({ ok: true, message: 'Import retiré.' })
    await act(async () => { fireEvent.click(bouton) })
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/^Retirer l’import du 01\/01\/2027 :/))
  })
})

describe('les originaux d’un lot (drapeau des originaux levé)', () => {
  const AVEC = { ...LOT, factures: [{ ...LOT.factures[0], fichier_chemin: 'd1/imports/l1/' + 'c'.repeat(64) + '.xml' }] }
  it('au chef : la confirmation dit qu’ils quittent le stockage, le geste les nomme, « Voir l’original » s’offre', async () => {
    etat.originaux = true
    appels.lire.mockResolvedValue(lue({ lots: [AVEC] }))
    appels.retirer.mockResolvedValue({ ok: true, message: 'Import retiré : 1 document quitte le dossier. Son original quitte le stockage ensuite.' })
    monter()
    expect(await screen.findByRole('button', { name: 'Voir l’original' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer l’import' }))
    await screen.findByText(/Son original quitte le stockage ensuite/)
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/Son original quitte le stockage ensuite/))
    expect(appels.retirer).toHaveBeenCalledWith('d1', AVEC, true, true)
  })
  it('au membre de l’équipe : la confirmation dit qu’ils restent', async () => {
    etat.originaux = true
    etat.chef = false
    appels.lire.mockResolvedValue(lue({ lots: [AVEC] }))
    appels.retirer.mockResolvedValue({ ok: true, message: 'Import retiré.' })
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer l’import' }))
    await waitFor(() => expect(appels.retirer).toHaveBeenCalledWith('d1', AVEC, true, false))
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/Son original reste dans le stockage : seul le chef du cabinet/))
  })
  // jourc-20#2 : la liste relue en entier tranche la réponse perdue — le lot absent, le retrait est FAIT, l'onglet se relit
  // (`onChange`) ; présent, illisible ou non relue, « peut-être fait » reste et rien ne se relit.
  it('la réponse du retrait perdue (sql-10#1) : le lot absent de la liste relue, le retrait est dit fait, l’original resté, l’onglet relu ; présent, rien de plus', async () => {
    etat.originaux = true
    const COUPE = 'La connexion à internet s’est coupée avant la réponse : le retrait est peut-être fait.'
    appels.retirer.mockResolvedValue({ ok: false, coupe: true, erreur: COUPE, lotId: 'l1', deposes: 1 })
    appels.lire.mockResolvedValueOnce(lue({ lots: [AVEC] })).mockResolvedValueOnce(lue({ lots: [] }))
    const onChange = vi.fn()
    monter(onChange)
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer l’import' }))
    await screen.findByText('L’import est retiré. Son original reste dans le stockage, sans ligne qui le désigne : il partira avec le dossier.')
    expect(screen.queryByText(/peut-être fait/)).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(1)
    cleanup()
    appels.lire.mockReset()
    appels.lire.mockResolvedValue(lue({ lots: [AVEC] }))
    const onChangePresent = vi.fn()
    monter(onChangePresent)
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer l’import' }))
    await screen.findByText(COUPE)
    expect(screen.queryByText(/sans ligne qui le désigne/)).toBeNull()
    expect(onChangePresent).not.toHaveBeenCalled()
  })
})

describe('« Voir l’original » : un CSV ou un texte se télécharge, le reste s’ouvre', () => {
  const lot = (extension: string) => ({ ...LOT, factures: [{ ...LOT.factures[0], fichier_chemin: `d1/imports/l1/${'c'.repeat(64)}${extension}` }] })
  beforeEach(() => {
    apercu.ouvrir.mockReset().mockResolvedValue({ ok: true })
    apercu.telecharger.mockReset().mockResolvedValue({ ok: true })
  })
  it.each(['.csv', '.txt'])('un original %s : téléchargé sous son nom, aucun onglet', async (extension) => {
    etat.originaux = true
    appels.lire.mockResolvedValue(lue({ lots: [lot(extension)] }))
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Voir l’original' }))
    await waitFor(() => expect(apercu.telecharger).toHaveBeenCalledWith('ventes', `d1/imports/l1/${'c'.repeat(64)}${extension}`, 60, 'd1', `${'c'.repeat(64)}${extension}`))
    expect(apercu.ouvrir).not.toHaveBeenCalled()
  })
  it('« Voir l’original » : deux clics dans le même rendu n’ouvrent qu’une fois', async () => {
    etat.originaux = true
    appels.lire.mockResolvedValue(lue({ lots: [lot('.pdf')] }))
    let relacher: (v: { ok: true }) => void = () => {}
    apercu.ouvrir.mockReset().mockReturnValue(new Promise((r) => { relacher = r }))
    monter()
    const bouton = await screen.findByRole('button', { name: 'Voir l’original' })
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(apercu.ouvrir).toHaveBeenCalledTimes(1)
    await act(async () => { relacher({ ok: true }) })
    act(() => { fireEvent.click(bouton) })
    expect(apercu.ouvrir).toHaveBeenCalledTimes(2)
  })
  it.each(['.xml', '.pdf'])('un original %s : ouvert dans un onglet comme avant', async (extension) => {
    etat.originaux = true
    appels.lire.mockResolvedValue(lue({ lots: [lot(extension)] }))
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Voir l’original' }))
    await waitFor(() => expect(apercu.ouvrir).toHaveBeenCalledWith('ventes', `d1/imports/l1/${'c'.repeat(64)}${extension}`, 60, 'd1'))
    expect(apercu.telecharger).not.toHaveBeenCalled()
  })
})

describe('la date de reprise', () => {
  it('se pose par le chef, son refus dit avant le clic', async () => {
    appels.lire.mockResolvedValue(lue({ repriseLe: null }))
    appels.fixer.mockResolvedValue({ ok: true, message: 'Date de reprise posée.' })
    monter()
    const mois = await screen.findByLabelText('Premier mois repris par l’application')
    fireEvent.change(mois, { target: { value: '2026-12' } })
    expect(screen.getByText(/suit le jour de la bascule/)).toBeTruthy()
    fireEvent.change(mois, { target: { value: '2026-10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Poser la date de reprise' }))
    await waitFor(() => expect(appels.fixer).toHaveBeenCalledWith('d1', '2026-10-01'))
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/se fige au premier import/))
  })
  it('n’est pas offerte au membre de l’équipe', async () => {
    etat.chef = false
    appels.lire.mockResolvedValue(lue({ repriseLe: null }))
    monter()
    await screen.findByText('pas encore posée')
    expect(screen.queryByLabelText('Premier mois repris par l’application')).toBeNull()
  })
})

// A8D2B-Q2 (« Couper en plusieurs imports », 11/11/2026) : des fichiers de formats différents déposés ensemble partent en un
// import par format. L'écran dit le découpage avant le clic, la confirmation nomme chaque import, les imports partent l'un
// après l'autre (le premier refus arrête la suite), et le bilan dit lequel est passé, lequel est refusé, lequel n'est pas parti ;
// ce qui est passé quitte les fichiers déposés, le reste y demeure.
describe('des formats mêlés, coupés en plusieurs imports (A8D2B-Q2)', () => {
  const UBL: FichierLu = {
    ...FICHIER, cle: 'd1-1', nom: 'fa119.ubl.xml', fichier: new File(['<y/>'], 'fa119.ubl.xml'), sha256: 'c'.repeat(64),
    lecture: { lue: { ...FACTURE, format: 'ubl', numero: 'FA-2025/119', date_emission: '2025-10-01' } },
  }

  async function deposerLesDeux() {
    appels.fichiers.mockResolvedValue([FICHIER, UBL])
    fireEvent.click(await screen.findByRole('button', { name: 'Reprendre des factures de l’ancien logiciel' }))
    fireEvent.change(screen.getByLabelText('Fichiers des factures'), { target: { files: [FICHIER.fichier, UBL.fichier] } })
    for (const nom of ['fa118.xml', 'fa119.ubl.xml']) {
      const article = await screen.findByRole('article', { name: `Fichier ${nom}` })
      fireEvent.change(within(article).getByLabelText('Type du client'), { target: { value: 'assujetti' } })
      fireEvent.change(within(article).getByLabelText('Transmission'), { target: { value: 'pdf' } })
      fireEvent.change(within(article).getByLabelText('Encaissé avant la reprise, net des remboursements (€)'), { target: { value: '0' } })
    }
  }

  it('l’interrupteur baissé : rien n’est lu ni rendu, aucun import', () => {
    etat.offert = false
    const { container } = monter()
    expect(container.innerHTML).toBe('')
    expect(appels.lire).not.toHaveBeenCalled()
    expect(appels.importer).not.toHaveBeenCalled()
  })

  it('dit le découpage avant le clic, le nomme à la confirmation, puis dit lequel est passé et lequel est refusé', async () => {
    const onChange = vi.fn()
    monter(onChange)
    await deposerLesDeux()
    const note = screen.getByRole('note', { name: 'Le découpage en imports' })
    expect(note.textContent).toMatch(/mêlent 2 formats : .* en 2 imports, l’un après l’autre/)
    // L'UBL commence le plus tôt : il part le premier.
    expect([...note.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      'Import 1 sur 2, au format UBL — 1 fichier : fa119.ubl.xml', 'Import 2 sur 2, au format CII — 1 fichier : fa118.xml'])
    expect(screen.queryByText(/ne mêle pas les formats/)).toBeNull()
    const bouton = screen.getByRole('button', { name: 'Importer 2 documents en 2 imports' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(false)

    appels.importer
      .mockResolvedValueOnce({ ok: true, message: '1 document repris de l’ancien logiciel.' })
      .mockResolvedValueOnce({ ok: false, erreur: 'Refus fictif de la base.' })
    appels.lire.mockResolvedValue(lue({ lots: [LOT], empreintes: ['c'.repeat(64)], numeros: ['FA-2025/119'] }))
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(window.confirm).toHaveBeenCalledTimes(1)
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(
      /^Ces fichiers partent en 2 imports[\s\S]*Import 1 sur 2, au format UBL \(1 fichier : fa119\.ubl\.xml\)[\s\S]*Import 2 sur 2, au format CII \(1 fichier : fa118\.xml\)/))
    await screen.findByRole('alert')
    expect(appels.importer).toHaveBeenCalledTimes(2)
    expect(appels.importer.mock.calls.map((c) => [c[1].format, c[1].factures.map((f: { cle: string }) => f.cle)])).toEqual([['ubl', ['d1-1']], ['cii', ['d1-0']]])
    expect(screen.getByRole('status').textContent).toBe('Import 1 sur 2, au format UBL : passé — 1 document repris de l’ancien logiciel.')
    expect(screen.getByRole('alert').textContent).toBe('Import 2 sur 2, au format CII : refusé, aucun de ses fichiers n’est repris — Refus fictif de la base.')
    // Le passé quitte les fichiers déposés ; le refusé y demeure, ses choix gardés.
    expect(screen.queryByRole('article', { name: 'Fichier fa119.ubl.xml' })).toBeNull()
    const reste = screen.getByRole('article', { name: 'Fichier fa118.xml' })
    expect((within(reste).getByLabelText('Type du client') as HTMLSelectElement).value).toBe('assujetti')
    expect(screen.getByRole('button', { name: 'Importer 1 document' })).toBeTruthy()
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  // UNE RÉPONSE PERDUE (relecture adverse du câblage, 12/12/2026) : le bilan disait « refusé, aucun de ses fichiers n’est repris »
  // d'un import que la base a peut-être fait ; il dit maintenant « sans réponse », et la liste se relit.
  it('la réponse du premier import perdue : ni « refusé » ni « aucun de ses fichiers n’est repris », la liste relue', async () => {
    monter()
    await deposerLesDeux()
    const lectures = appels.lire.mock.calls.length
    appels.importer.mockResolvedValue({ ok: false, coupe: true, erreur: 'La connexion à internet s’est coupée avant la réponse : l’import est peut-être fait. Relisez la liste une fois le réseau revenu, avant de recommencer.' })
    fireEvent.click(screen.getByRole('button', { name: 'Importer 2 documents en 2 imports' }))
    const alerte = await screen.findByRole('alert')
    expect(appels.importer).toHaveBeenCalledTimes(1)
    expect(alerte.textContent).toMatch(/^Import 1 sur 2, au format UBL : sans réponse — La connexion à internet s’est coupée avant la réponse : l’import est peut-être fait\./)
    expect(alerte.textContent).not.toMatch(/refusé|aucun de ses fichiers/)
    expect(appels.lire.mock.calls.length).toBe(lectures + 1)
  })

  // COUP-Q5 (A) : la liste relue ne porte pas le lot coupé — ses originaux déposés restent sans facture, et c'est dit ; elle le
  // porte, rien de plus ne se dit.
  it('COUP-Q5 : la réponse perdue et le lot absent de la liste relue, ses originaux déposés se disent sans facture', async () => {
    const { unmount } = monter()
    await deposerLesDeux()
    appels.importer.mockResolvedValue({ ok: false, coupe: true, erreur: 'Coupure fictive.', lotId: 'lot-coupe', deposes: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'Importer 2 documents en 2 imports' }))
    expect((await screen.findByRole('alert')).textContent)
      .toContain('1 fichier déposé reste sans facture ; il ne compte nulle part : le seau des ventes ne le retire pas')
    unmount()
    appels.lire.mockResolvedValue(lue())
    monter()
    await deposerLesDeux()
    appels.importer.mockResolvedValue({ ok: false, coupe: true, erreur: 'Coupure fictive.', lotId: 'l1', deposes: 1 })
    appels.lire.mockResolvedValue(lue({ lots: [LOT] }))
    fireEvent.click(screen.getByRole('button', { name: 'Importer 2 documents en 2 imports' }))
    expect((await screen.findByRole('alert')).textContent).not.toContain('sans facture')
  })

  it('le premier import refusé : le suivant ne part pas, et c’est dit ; rien n’est relu comme fait', async () => {
    const onChange = vi.fn()
    monter(onChange)
    await deposerLesDeux()
    appels.importer.mockResolvedValue({ ok: false, erreur: 'Refus fictif de la base.' })
    fireEvent.click(screen.getByRole('button', { name: 'Importer 2 documents en 2 imports' }))
    const alerte = await screen.findByRole('alert')
    expect(appels.importer).toHaveBeenCalledTimes(1)
    expect(alerte.textContent).toBe('Import 1 sur 2, au format UBL : refusé, aucun de ses fichiers n’est repris — Refus fictif de la base. '
      + 'Import 2 sur 2, au format CII : pas parti, un import qui le précède n’est pas passé ; ses fichiers restent à reprendre.')
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(onChange).not.toHaveBeenCalled()
  })
})
