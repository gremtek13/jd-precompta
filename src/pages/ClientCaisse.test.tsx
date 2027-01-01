import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientCaisse from './ClientCaisse'
import { motsDuCabinet } from '../lib/espaceVentes'
import { GESTE_ABSENT_APRES_LA_COUPURE, GESTE_PEUT_ETRE_ENREGISTRE, SOLDE_NON_EXPLIQUE, type JourDeLaCaisseDuClient, type OperationDuClient } from '../lib/caisseClient'

// « MA CAISSE » (espace client, ligne 26.6, étape C12a) : l'écran du praticien qui porte la case « Caisse ». Ce que ces cas
// gardent :
//  1. « Chargement… » d'abord, rien d'offert ; la case relue à la BASE : absente ou illisible, rien n'est montré ;
//  2. la caisse lue en entier : le mois jour par jour, le solde LU, ses saisies à lui avec leurs gestes, celles de son
//     cabinet sans geste ;
//  3. une lecture partielle, une caisse qui ne se recompose pas, une année figée, un dossier qui n'est plus exonéré ni en
//     franchise, une nature absente : l'écran le dit et n'offre AUCUN geste ;
//  4. les refus de la base dits AVANT le clic, sur la saisie telle qu'elle part ;
//  5. chaque geste par sa fonction seule, après une confirmation qui nomme ce qui part, sous UN verrou relâché après la
//     relecture : deux clics dans le même `act`, un seul appel ; le refus de la base dit après le clic ;
//  6. aucune forme du cabinet dans ce qui s'affiche (`motsDuCabinet`).
// Le faux client APPLIQUE les filtres (src/test/filtresPostgrest.ts). Données FICTIVES.

const MOI = 'u-client'

const faux = vi.hoisted(() => ({
  droits: {} as unknown,
  dossier: {} as Record<string, unknown>,
  categories: [] as Record<string, unknown>[],
  operations: [] as Record<string, unknown>[],
  pieces: [] as Record<string, unknown>[],
  jours: {} as Record<number, Record<string, unknown>[]>,
  muetApres: {} as Record<string, number>,
  retenirLectures: false,
  lecturesEnAttente: [] as (() => void)[],
  retenirRpc: false,
  rpcEnAttente: [] as (() => void)[],
  refusRpc: null as string | null,
  // Une connexion coupée (relecture adverse du 12/12/2026) : l'écriture ne rend que le message du navigateur, et, posé,
  // `coupeApresEcriture` coupe aussi les lectures qui suivent (le réseau toujours absent à la relecture).
  coupureRpc: false,
  coupeApresEcriture: false,
  lecturesCoupees: false,
  // La base a écrit avant que la réponse ne se perde (CAISSE-COUPE-Q1) : les opérations envoyées entrent dans la caisse.
  ecritAvantCoupure: false,
  ecritures: [] as { nom: string; args: Record<string, unknown> }[],
  lectures: [] as string[],
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'd1', session: { user: { id: 'u-client' }, access_token: 'jeton-fictif' } }),
}))

vi.mock('../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn } = await import('../test/filtresPostgrest')
  const attendreLecture = () => (faux.retenirLectures ? new Promise<void>((r) => { faux.lecturesEnAttente.push(r) }) : Promise.resolve())
  function chaine(nom: string, lignes: () => Record<string, unknown>[]) {
    const predicats: ((l: Record<string, unknown>) => boolean)[] = []
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    const reponse = () => {
      faux.lectures.push(nom)
      const toutes = filtrer(lignes(), predicats)
      return { data: toutes.slice(debut, Math.min(fin + 1, toutes.length, faux.muetApres[nom] ?? Infinity)), error: null, count: toutes.length }
    }
    const c: Record<string, unknown> = {
      select: () => c,
      eq: (col: string, v: unknown) => { predicats.push(predicatEq(col, v)); return c },
      in: (col: string, v: unknown[]) => { predicats.push(predicatIn(col, v)); return c },
      order: () => c,
      range: (d: number, f: number) => { debut = d; fin = f; return c },
      maybeSingle: () => attendreLecture().then(() => {
        const r = reponse()
        return { data: r.data[0] ?? null, error: null }
      }),
      then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => attendreLecture().then(reponse).then(suite, echec),
    }
    return c
  }
  return {
    supabase: {
      rpc: (nom: string, args: Record<string, unknown>) => {
        const coupure = { message: 'TypeError: Load failed', details: 'TypeError: Load failed', hint: '', code: '' }
        if (nom === 'droits_sur_le_dossier') {
          return attendreLecture().then(() => (faux.lecturesCoupees ? { data: null, error: coupure } : { data: faux.droits, error: null }))
        }
        if (nom === 'caisse_du_client') return chaine('caisse_du_client', () => faux.jours[args.p_annee as number] ?? [])
        faux.ecritures.push({ nom, args })
        if (faux.coupureRpc) {
          if (faux.ecritAvantCoupure && nom === 'enregistrer_operations_de_caisse') {
            for (const [i, o] of (args.p_operations as Record<string, unknown>[]).entries()) {
              faux.operations.push({
                id: `coupe-${i}`, dossier_id: 'd1', genre: o.genre, date: o.date, montant: o.montant, categorie_id: 'n1', taux_tva: null,
                encaissements_du_jour: [], piece_id: null, origine: 'client', remplace_id: null, cree_le: '2026-12-14T08:00:00Z',
                cree_par: 'u-client', retire_le: null,
              })
            }
          }
          if (faux.coupeApresEcriture) faux.lecturesCoupees = true
          return Promise.resolve({ data: null, error: coupure })
        }
        const repondre = () => (faux.refusRpc ? { data: null, error: { message: faux.refusRpc, code: '22023' } } : { data: { id: 'neuf' }, error: null })
        if (faux.retenirRpc) return new Promise((r) => { faux.rpcEnAttente.push(() => r(repondre())) })
        return Promise.resolve(repondre())
      },
      from: (table: string) => {
        if (table === 'dossiers') return chaine(table, () => [faux.dossier])
        if (table === 'categories') return chaine(table, () => faux.categories)
        if (table === 'operations_caisse') return chaine(table, () => faux.operations)
        if (table === 'pieces') return chaine(table, () => faux.pieces)
        throw new Error(`Table non attendue : ${table}`)
      },
    },
  }
})

const operation = (o: Partial<OperationDuClient>): Record<string, unknown> => ({
  id: 'o0', dossier_id: 'd1', genre: 'recette', date: '2026-11-01', montant: 100, categorie_id: 'n1', taux_tva: null,
  encaissements_du_jour: [], piece_id: null, origine: 'client', remplace_id: null, cree_le: '2026-11-01T18:00:00Z',
  cree_par: MOI, retire_le: null, ...o,
})
const jour = (o: Partial<JourDeLaCaisseDuClient>): Record<string, unknown> => ({
  jour: '2026-11-01', report: 0, ouverture: 0, operations: 0, releve: 0, especes_des_factures: 0, encaissements_du_jour: [],
  solde: 0, fige: false, ...o,
})

// Une caisse : 50 € reportés de 2025 ; le 1er novembre, une recette du praticien (100 €), un prélèvement de son cabinet
// (30 €), une recette retirée, et des espèces d'une facture (20 €) ; le soir, 140 €.
function poser() {
  faux.droits = { cabinet: false, membre: true, ventes: false, banque: false, caisse: true }
  faux.dossier = { id: 'd1', statut_tva: 'exonere', mode_comptable: 'tresorerie', assujetti_tva: false, categorie_recettes_client: 'n1' }
  faux.categories = [{ id: 'n1', dossier_id: null, compte_comptable: '706000' }]
  faux.operations = [
    operation({ id: 'o2' }),
    operation({ id: 'o3', genre: 'prelevement', montant: 30, categorie_id: null, origine: 'cabinet', cree_par: 'u-cabinet', cree_le: '2026-11-01T19:00:00Z' }),
    operation({ id: 'o4', montant: 60, retire_le: '2026-11-01T20:00:00Z' }),
  ]
  faux.jours = {
    2026: [
      jour({ jour: '2026-01-01', report: 50, solde: 50 }),
      jour({ jour: '2026-11-01', operations: 70, especes_des_factures: 20, encaissements_du_jour: ['e1'], solde: 140 }),
    ],
  }
  faux.pieces = []
  faux.muetApres = {}
  faux.retenirLectures = false
  faux.lecturesEnAttente = []
  faux.retenirRpc = false
  faux.rpcEnAttente = []
  faux.refusRpc = null
  faux.coupureRpc = false
  faux.coupeApresEcriture = false
  faux.lecturesCoupees = false
  faux.ecritAvantCoupure = false
  faux.ecritures = []
  faux.lectures = []
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-02T10:00:00Z'))
  poser()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function monter() {
  render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
  await screen.findByText(/Novembre 2026/)
}

const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const sansBouton = (nom: string | RegExp) => expect(screen.queryByRole('button', { name: nom })).toBeNull()
function remplir(genre: string, date: string, montant: string) {
  fireEvent.change(screen.getByLabelText('Quoi'), { target: { value: genre } })
  fireEvent.change(screen.getByLabelText('Jour'), { target: { value: date } })
  fireEvent.change(screen.getByLabelText('Montant (€)'), { target: { value: montant } })
}

describe('avant la lecture, et la case relue à la base', () => {
  it('dit « Chargement… » et n’offre rien tant que rien n’est revenu', async () => {
    faux.retenirLectures = true
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
    sansBouton('Enregistrer')
    faux.retenirLectures = false
    await act(async () => { for (const r of faux.lecturesEnAttente.splice(0)) r() })
    await screen.findByText(/Novembre 2026/)
  })

  it('sans la case « Caisse » à la base, ne montre ni n’offre rien', async () => {
    faux.droits = { cabinet: false, membre: true, ventes: false, banque: false, caisse: false }
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    await screen.findByText(/Ton cabinet n’a pas ouvert « Ma caisse »/)
    expect(screen.queryByRole('table')).toBeNull()
    sansBouton('Enregistrer')
  })

  // PRAT2 (02/12/2026) : le motif de la base n'entre pas dans la phrase du praticien — l'infobulle le porte (PRAT-Q1).
  it('des droits illisibles ferment l’écran ; la phrase sans le motif, le motif en infobulle', async () => {
    faux.droits = []
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    const phrase = await screen.findByText(/^Ta caisse ne s’affiche pas : ton accès à ta caisse n’a pas pu être vérifié\. Sans elle/)
    expect(phrase.getAttribute('title')).toBe('droits illisibles')
    expect(document.body.textContent).not.toContain('droits illisibles')
    sansBouton('Enregistrer')
  })
})

describe('la caisse lue en entier', () => {
  it('montre le mois jour par jour, le solde lu, et les gestes sur ses seules saisies', async () => {
    await monter()
    const lignes = screen.getAllByRole('row').slice(1).map((r) => r.textContent?.replace(/\s+/g, ' '))
    expect(lignes).toHaveLength(3)
    expect(lignes[0]).toMatch(/^01\/11\/2026Recettes en espèces · saisie par toi100,00\s€\s*Corriger.*Retirer/)
    expect(lignes[1]).toMatch(/Prélèvement pour toi · saisie par ton cabinet−30,00\s€/)
    // Le genre et son auteur en un seul bloc : repliée en fiche, la cellule ne les écarte plus en deux colonnes (04/12/2026).
    for (const quoi of document.querySelectorAll('td[data-libelle="Quoi"]')) expect(quoi.childNodes).toHaveLength(1)
    expect(lignes[1]).not.toMatch(/Corriger|Retirer/)
    expect(lignes[2]).toMatch(/Espèces de tes factures, déjà dans ta caisse20,00\s€140,00\s€/)
    expect(screen.getByText(/Au 02\/11\/2026/).parentElement?.textContent).toMatch(/140,00\s€/)
    expect(screen.getByText(/Retirées ou remplacées en novembre 2026 \(1\)/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Retirer' })).toHaveLength(1)
    expect(bouton('Enregistrer')).toBeTruthy()
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
  })

  // Relecture du parcours du praticien à 390 px (04/12/2026) : « à la fin de août », « aucun jour de août ».
  it('élide la préposition devant un mois qui commence par une voyelle', async () => {
    vi.setSystemTime(new Date('2026-08-10T10:00:00Z'))
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    await screen.findByText(/Août 2026/)
    expect(screen.getByText(/Au 10\/08\/2026/).parentElement?.textContent).toMatch(/à la fin d’août 2026 :/)
    expect(screen.getByText('Ta caisse n’a bougé aucun jour d’août 2026.')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/de août/)
  })

  it('nomme le paiement d’une pièce par le jour de son dépôt, jamais par son fichier (étape C12b), sans geste ici', async () => {
    faux.pieces = [{ id: 'p1', dossier_id: 'd1', nom_fichier: 'facture-fournisseur.pdf', created_at: '2026-03-05T09:00:00Z' }]
    faux.operations.push(operation({ id: 'o5', genre: 'paiement', montant: -20, categorie_id: null, piece_id: 'p1', cree_le: '2026-11-01T21:00:00Z' }))
    faux.jours[2026][1] = jour({ jour: '2026-11-01', operations: 50, especes_des_factures: 20, encaissements_du_jour: ['e1'], solde: 120 })
    await monter()
    const ligne = (await screen.findByText(/Paiement de la pièce déposée le 05\/03\/2026/)).closest('tr') as HTMLElement
    expect(ligne.textContent).toMatch(/saisie par toi−20,00\s€/)
    expect(ligne.textContent).not.toMatch(/facture-fournisseur|Corriger|Retirer/)
    expect(faux.lectures).toContain('pieces')
  })

  it('sans le jour de dépôt lu, nomme le paiement par son sens seul', async () => {
    faux.operations.push(operation({ id: 'o5', genre: 'paiement', montant: -20, categorie_id: null, piece_id: 'p1', cree_le: '2026-11-01T21:00:00Z' }))
    faux.jours[2026][1] = jour({ jour: '2026-11-01', operations: 50, especes_des_factures: 20, encaissements_du_jour: ['e1'], solde: 120 })
    faux.muetApres = { pieces: 0 }
    faux.pieces = [{ id: 'p1', dossier_id: 'd1', created_at: '2026-03-05T09:00:00Z' }]
    await monter()
    await screen.findByText('Pièce payée en espèces')
    expect(screen.queryByText(/déposée le/)).toBeNull()
  })

  it('lue en partie : le bandeau, ni caisse ni geste', async () => {
    faux.muetApres = { operations_caisse: 1 }
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    await screen.findByText(/Tes opérations de caisse n'ont pas pu être affichées en entier/)
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByTestId('caisse-veille-du-mois')).toBeNull()
    sansBouton('Enregistrer')
    sansBouton('Retirer')
  })

  it('les jours lus en partie : le bandeau, ni caisse ni geste', async () => {
    faux.muetApres = { caisse_du_client: 1 }
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    await screen.findByText(/Les jours de ta caisse n'ont pas pu être affichés en entier/)
    expect(screen.queryByRole('table')).toBeNull()
    sansBouton('Enregistrer')
  })

  it('une caisse qui ne se recompose pas : dite, sans geste', async () => {
    faux.jours[2026][1] = { ...faux.jours[2026][1], solde: 141 }
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    await screen.findByText(/Ta caisse ne se recompose pas sur ce qui a été lu \(le solde du 01\/11\/2026 ne se recompose pas\)/)
    sansBouton('Enregistrer')
    sansBouton('Retirer')
    // RACLI-Q2 (A) : le solde lu en base et le tableau des jours restent, une phrase sous le solde dit ce qu'ils n'affirment plus.
    expect(screen.getByTestId('solde-non-explique').textContent).toBe(SOLDE_NON_EXPLIQUE)
    expect(screen.getByText('Ta caisse')).toBeTruthy()
    expect(screen.queryByRole('table')).not.toBeNull()
    // Le solde de la veille du mois vient de la caisse rejouée : elle ne se recompose pas, il se tait.
    expect(screen.queryByTestId('caisse-veille-du-mois')).toBeNull()
  })

  // Relecture d'écran du 24/12/2026 : le premier « Caisse le soir » d'un mois se lisait sans le solde d'où il part.
  it('en tête d’un mois qui suit l’ouverture, dit la caisse au soir de la veille', async () => {
    await monter()
    expect(screen.getByTestId('caisse-veille-du-mois').textContent).toMatch(/^Caisse au soir du 31\/10\/2026 : 50,00\s€$/)
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
  })

  it('le mois de l’ouverture : la ligne de l’ouverture le dit, pas de solde de la veille', async () => {
    faux.jours = { 2026: [jour({ jour: '2026-11-01', ouverture: 50, operations: 70, especes_des_factures: 20, encaissements_du_jour: ['e1'], solde: 190 })] }
    await monter()
    expect(screen.getByText('Ouverture de ta caisse (reprise par ton cabinet)')).toBeTruthy()
    expect(screen.queryByTestId('caisse-veille-du-mois')).toBeNull()
  })

  it('une caisse qui se recompose : pas de phrase sous le solde (RACLI-Q2 (A))', async () => {
    await monter()
    expect(screen.queryByTestId('solde-non-explique')).toBeNull()
  })

  it('un dossier qui n’est plus exonéré ni en franchise : dit, sans geste', async () => {
    faux.dossier = { ...faux.dossier, statut_tva: 'redevable', assujetti_tva: true }
    await monter()
    expect(screen.getByText(/suppose un dossier exonéré de TVA ou en franchise en base : ton cabinet tient ta caisse/)).toBeTruthy()
    sansBouton('Enregistrer')
    sansBouton('Retirer')
    sansBouton('Corriger')
  })

  it('la nature des recettes absente : dite, sans geste', async () => {
    faux.dossier = { ...faux.dossier, categorie_recettes_client: null }
    await monter()
    expect(screen.getByText(/Ton cabinet n'a pas fixé la nature de tes recettes en espèces/)).toBeTruthy()
    sansBouton('Enregistrer')
    sansBouton('Retirer')
  })

  it('une année figée : dite, sans geste', async () => {
    faux.jours[2026] = faux.jours[2026].map((j) => ({ ...j, fige: true }))
    await monter()
    expect(screen.getByText(/Ton cabinet a validé tes comptes de 2026 : ta caisse de cette année ne change plus/)).toBeTruthy()
    sansBouton('Enregistrer')
    sansBouton('Retirer')
  })

  it('en janvier, l’année en cours gardée : « Rien encore en 2027 », et un geste vers 2026 (CLI6-Q1 (B))', async () => {
    vi.setSystemTime(new Date('2027-01-05T10:00:00Z'))
    faux.jours[2027] = [jour({ jour: '2027-01-01', report: 140, solde: 140 })]
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    await screen.findByText(/Janvier 2027/)
    expect((screen.getByLabelText('Année') as HTMLSelectElement).value).toBe('2027')
    expect(screen.getByTestId('rien-encore').textContent).toContain('Rien encore en 2027.')
    await act(async () => { fireEvent.click(bouton('Voir 2026')) })
    await screen.findByText(/Décembre 2026/)
    expect((screen.getByLabelText('Année') as HTMLSelectElement).value).toBe('2026')
    expect(screen.queryByTestId('rien-encore')).toBeNull()
  })

  it('lue en partie, ne dit jamais « Rien encore » (CLI6-Q1)', async () => {
    vi.setSystemTime(new Date('2027-01-05T10:00:00Z'))
    faux.jours[2027] = [jour({ jour: '2027-01-01', report: 140, solde: 140 })]
    faux.muetApres = { operations_caisse: 1 }
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    await screen.findByText(/Tes opérations de caisse n'ont pas pu être affichées en entier/)
    expect(screen.queryByTestId('rien-encore')).toBeNull()
  })

  it('une autre année se relit, « Chargement… » d’abord', async () => {
    faux.jours[2025] = [jour({ jour: '2025-12-31', operations: 50, solde: 50 })]
    faux.operations = [...faux.operations, operation({ id: 'o1', date: '2025-12-31', montant: 50 })]
    await monter()
    faux.retenirLectures = true
    fireEvent.change(screen.getByLabelText('Année'), { target: { value: '2025' } })
    expect(screen.getByText('Chargement…')).toBeTruthy()
    sansBouton('Enregistrer')
    faux.retenirLectures = false
    await act(async () => { for (const r of faux.lecturesEnAttente.splice(0)) r() })
    await act(async () => { for (const r of faux.lecturesEnAttente.splice(0)) r() })
    await screen.findByText(/Décembre 2025/)
    expect(faux.lectures.filter((l) => l === 'caisse_du_client').length).toBeGreaterThanOrEqual(3)
  })
})

describe('les refus de la base, avant le clic', () => {
  it('le prélèvement qui viderait la caisse, la date à venir, le montant au centime, l’année affichée', async () => {
    await monter()
    remplir('prelevement', '2026-11-01', '500')
    // Les montants au format de l'application, insécables compris, jamais « 5000,00 € » comme la base les écrit.
    expect(screen.getByRole('alert').textContent).toBe('Ce prélèvement de 500,00\u00a0€ rendrait la caisse négative le 01/11/2026 (−360,00\u00a0€) : saisis d\'abord les recettes en espèces qui le précèdent.')
    remplir('prelevement', '2026-11-01', '5000')
    expect(screen.getByRole('alert').textContent).toBe('Ce prélèvement de 5\u202f000,00\u00a0€ rendrait la caisse négative le 01/11/2026 (−4\u202f860,00\u00a0€) : saisis d\'abord les recettes en espèces qui le précèdent.')
    remplir('prelevement', '2026-11-01', '500')
    expect((bouton('Enregistrer') as HTMLButtonElement).disabled).toBe(true)
    remplir('apport', '2026-11-03', '10')
    expect(screen.getByRole('alert').textContent).toBe('Une opération de caisse ne se date pas dans l\'avenir : nous sommes le 02/11/2026.')
    remplir('recette', '2026-11-02', '10,005')
    expect(screen.getByRole('alert').textContent).toBe('Le montant d\'une opération de caisse est au centime.')
    remplir('recette', '2026-11-02', '12 50')
    expect(screen.getByRole('alert').textContent).toMatch(/^Le montant n’est pas un nombre/)
    remplir('recette', '2025-11-02', '10')
    expect(screen.getByRole('alert').textContent).toMatch(/^Choisis une date de 2026/)
    expect((bouton('Enregistrer') as HTMLButtonElement).disabled).toBe(true)
    expect(faux.ecritures).toEqual([])
  })
})

describe('les gestes', () => {
  it('saisit une recette : la confirmation nomme ce qui part, un seul appel pour deux clics, puis la relecture', async () => {
    await monter()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    remplir('recette', '2026-11-01', '25,50')
    const lecturesAvant = faux.lectures.filter((l) => l === 'caisse_du_client').length
    faux.retenirRpc = true
    await act(async () => {
      fireEvent.click(bouton('Enregistrer'))
      fireEvent.click(bouton('Enregistrer'))
    })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(/^Enregistrer une recette du 01\/11\/2026 de 25,50\s€ \? Ta caisse du 01\/11\/2026 passera à 165,50\s€\./)
    expect(faux.ecritures).toEqual([{
      nom: 'enregistrer_operation_caisse',
      args: {
        p_dossier_id: 'd1', p_genre: 'recette', p_date: '2026-11-01', p_montant: 25.5, p_categorie_id: null, p_taux_tva: null,
        p_encaissements_du_jour: ['e1'], p_ecritures: null,
      },
    }])
    // Pendant l'écriture, aucun autre geste n'est offert.
    expect((bouton('Retirer') as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { for (const r of faux.rpcEnAttente.splice(0)) r() })
    await screen.findByText(/^Enregistré : une recette du 01\/11\/2026/)
    expect(faux.lectures.filter((l) => l === 'caisse_du_client').length).toBe(lecturesAvant + 1)
  })

  // Parcours du praticien à 390 px (18/12/2026) : l'issue s'écrit au-dessus du formulaire, hors de l'écran du téléphone ; elle se
  // ramène à la vue une fois le geste fini, relecture comprise — jamais pendant, le tableau pouvant encore changer de hauteur.
  it('ramène l’issue du geste à la vue, une fois la relecture revenue', async () => {
    const defiler = vi.fn()
    const avant = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = defiler
    try {
      await monter()
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      remplir('recette', '2026-11-01', '25,50')
      faux.retenirRpc = true
      await act(async () => { fireEvent.click(bouton('Enregistrer')) })
      expect(defiler).not.toHaveBeenCalled()
      await act(async () => { for (const r of faux.rpcEnAttente.splice(0)) r() })
      const issue = await screen.findByText(/^Enregistré : une recette du 01\/11\/2026/)
      await waitFor(() => expect(defiler).toHaveBeenCalledWith({ block: 'nearest' }))
      expect(defiler.mock.contexts.at(-1)).toBe(issue)
    } finally {
      Element.prototype.scrollIntoView = avant
    }
  })

  // GESTES-Q1 (A), parcours du praticien du 18/12/2026 : « Enregistrer » touché, le bouton se désactive pendant l'écriture et le
  // focus retombait sur la page ; fini le geste, il va au message du résultat. Un focus encore tenu ailleurs ne se déplace pas.
  it('rend le focus perdu au message du résultat, une fois le geste fini', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    remplir('recette', '2026-11-01', '25,50')
    faux.retenirRpc = true
    const enregistrer = bouton('Enregistrer')
    enregistrer.focus()
    await act(async () => { fireEvent.click(enregistrer) })
    // Le bouton cliqué quitte le focus (désactivé, ou retiré par la relecture).
    // jsdom ne blur pas un bouton désactivé : le focus retombe sur le document, comme dans un navigateur.
    act(() => { document.body.tabIndex = -1; document.body.focus(); document.body.removeAttribute('tabindex') })
    expect(document.activeElement).toBe(document.body)
    await act(async () => { for (const r of faux.rpcEnAttente.splice(0)) r() })
    const issue = await screen.findByText(/^Enregistré : une recette du 01\/11\/2026/)
    await waitFor(() => expect(document.activeElement).toBe(issue))
  })

  it('ne déplace pas un focus encore tenu par un champ de la page', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    remplir('recette', '2026-11-01', '25,50')
    faux.retenirRpc = true
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    // Un élément que le geste ne désactive pas (hors de l'écran) : le focus qu'il tient ne se déplace pas.
    const ailleurs = document.body.appendChild(document.createElement('input'))
    act(() => { ailleurs.focus() })
    await act(async () => { for (const r of faux.rpcEnAttente.splice(0)) r() })
    const issue = await screen.findByText(/^Enregistré : une recette du 01\/11\/2026/)
    await new Promise((r) => setTimeout(r, 20))
    expect(document.activeElement).toBe(ailleurs)
    expect(document.activeElement).not.toBe(issue)
    ailleurs.remove()
  })

  it('un montant recopié avec ses milliers, « 1 234,56 », part à 1234.56', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    remplir('apport', '2026-11-01', '1 234,56')
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    expect(faux.ecritures.map((e) => e.args.p_montant)).toEqual([1234.56])
  })

  it('ne part pas sans la confirmation', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    remplir('apport', '2026-11-02', '10')
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    expect(faux.ecritures).toEqual([])
  })

  it('retire sa saisie : la confirmation, un seul appel pour deux clics', async () => {
    await monter()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.retenirRpc = true
    await act(async () => {
      fireEvent.click(bouton('Retirer'))
      fireEvent.click(bouton('Retirer'))
    })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(/^Retirer la recette du 01\/11\/2026 de 100,00\s€ \? .* passera à 40,00\s€\.$/)
    expect(faux.ecritures).toEqual([{ nom: 'retirer_operation_caisse', args: { p_dossier_id: 'd1', p_operation_id: 'o2' } }])
    await act(async () => { for (const r of faux.rpcEnAttente.splice(0)) r() })
    await screen.findByText(/^Retiré : la recette du 01\/11\/2026/)
  })

  it('retient le retrait qui viderait la caisse, avant le clic', async () => {
    faux.operations = [...faux.operations, operation({ id: 'o5', genre: 'prelevement', date: '2026-11-02', montant: 130, categorie_id: null, cree_le: '2026-11-02T08:00:00Z' })]
    faux.jours[2026] = [...faux.jours[2026], jour({ jour: '2026-11-02', operations: -130, solde: 10 })]
    await monter()
    const retirer = screen.getAllByRole('button', { name: 'Retirer' })
    expect((retirer[0] as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/^Retirer cette recette de 100,00 € rendrait la caisse négative le 02\/11\/2026 \(−90,00 €\)/)).toBeTruthy()
  })

  it('corrige sa saisie : le formulaire la reprend, la confirmation nomme l’ancienne et la nouvelle', async () => {
    await monter()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(bouton('Corriger'))
    expect((screen.getByLabelText('Montant (€)') as HTMLInputElement).value).toBe('100')
    fireEvent.change(screen.getByLabelText('Montant (€)'), { target: { value: '90' } })
    await act(async () => {
      fireEvent.click(bouton('Remplacer'))
      fireEvent.click(bouton('Remplacer'))
    })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(/^Remplacer la recette du 01\/11\/2026 de 100,00\s€ par une recette du 01\/11\/2026 de 90,00\s€ \?.* passera à 130,00\s€\.$/)
    expect(faux.ecritures).toEqual([{
      nom: 'remplacer_operation_caisse',
      args: {
        p_dossier_id: 'd1', p_operation_id: 'o2', p_genre: 'recette', p_date: '2026-11-01', p_montant: 90, p_categorie_id: null,
        p_taux_tva: null, p_encaissements_du_jour: ['e1'], p_ecritures: null,
      },
    }])
    await screen.findByText(/^Corrigé : une recette du 01\/11\/2026/)
    sansBouton('Remplacer')
  })

  it('dit le refus de la base après le clic, et relit', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.refusRpc = 'Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.'
    await act(async () => { fireEvent.click(bouton('Retirer')) })
    expect((await screen.findByRole('alert')).textContent)
      .toBe('Ta saisie n’a pas été retirée : Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse.')
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
  })
})

// LA SAISIE D'UN MOIS (C12A-Q1, le 04/11/2026, « L'ajouter maintenant ») : repliée d'abord ; ses refus avant le clic, nommés
// par leur rang et leur jour ; une confirmation qui nomme le nombre d'opérations, ce qui entre et sort, et la caisse du
// dernier jour ; UN appel à `enregistrer_operations_de_caisse`, le tableau tel qu'il part ; le verrou de tous les gestes,
// relâché après la relecture ; rien sur une lecture partielle.
describe('la saisie d’un mois (C12A-Q1)', () => {
  const ouvrirLeMois = () => fireEvent.click(bouton('Saisir un mois…'))
  function ligneDuMois(i: number, genre: string, date: string, montant: string) {
    fireEvent.change(screen.getByLabelText(`Quoi, ligne ${i}`), { target: { value: genre } })
    fireEvent.change(screen.getByLabelText(`Jour, ligne ${i}`), { target: { value: date } })
    fireEvent.change(screen.getByLabelText(`Montant, ligne ${i}`), { target: { value: montant } })
  }
  const enregistrerLeMois = () => screen.getByRole('button', { name: /^Enregistrer le mois/ }) as HTMLButtonElement

  it('repliée d’abord ; ouverte, trois lignes vides et rien à enregistrer', async () => {
    await monter()
    expect(screen.queryByLabelText('Quoi, ligne 1')).toBeNull()
    ouvrirLeMois()
    expect(screen.getByLabelText('Quoi, ligne 3')).toBeTruthy()
    expect(enregistrerLeMois().textContent).toBe('Enregistrer le mois (0 opération)')
    expect(enregistrerLeMois().disabled).toBe(true)
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
  })

  it('enregistre un mois : la confirmation nomme ce qui part, un seul appel pour deux clics, le tableau tel qu’il part, puis la relecture', async () => {
    await monter()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    ouvrirLeMois()
    // Un prélèvement placé avant l'apport qui le couvre : la caisse se juge à la fin de la saisie.
    ligneDuMois(1, 'prelevement', '2026-10-21', '60')
    ligneDuMois(2, 'apport', '2026-10-20', '100')
    ligneDuMois(3, 'recette', '2026-10-22', '42,50')
    expect(enregistrerLeMois().textContent).toBe('Enregistrer le mois (3 opérations)')
    expect(enregistrerLeMois().disabled).toBe(false)
    const lecturesAvant = faux.lectures.filter((l) => l === 'caisse_du_client').length
    faux.retenirRpc = true
    await act(async () => { fireEvent.click(enregistrerLeMois()); fireEvent.click(enregistrerLeMois()) })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(new RegExp('^Enregistrer 3 opérations d’un coup \\? Elles font entrer 142,50\\s€ dans ta caisse '
      + 'et en sortir 60,00\\s€ ; ta caisse du 22/10/2026 passera à 132,50\\s€\\. Tout part ensemble, ou rien\\. Ton cabinet les retrouve dans ta caisse\\.$'))
    expect(faux.ecritures).toEqual([{
      nom: 'enregistrer_operations_de_caisse',
      args: {
        p_dossier_id: 'd1',
        p_operations: [
          { genre: 'prelevement', date: '2026-10-21', montant: 60 },
          { genre: 'apport', date: '2026-10-20', montant: 100 },
          { genre: 'recette', date: '2026-10-22', montant: 42.5, encaissements_du_jour: [] },
        ],
      },
    }])
    // Pendant l'écriture, aucun geste n'est offert : ni le mois, ni la saisie d'un jour, ni un retrait.
    expect(enregistrerLeMois().disabled).toBe(true)
    expect((bouton('Retirer') as HTMLButtonElement).disabled).toBe(true)
    expect((bouton('Enregistrer') as HTMLButtonElement).disabled).toBe(true)
    // La base a écrit ; la relecture est retenue : le verrou tient.
    faux.retenirLectures = true
    await act(async () => { for (const r of faux.rpcEnAttente.splice(0)) r() })
    expect((bouton('Retirer') as HTMLButtonElement).disabled).toBe(true)
    faux.retenirLectures = false
    await act(async () => { for (const r of faux.lecturesEnAttente.splice(0)) r() })
    await screen.findByText('Enregistrées : 3 opérations.')
    expect(faux.lectures.filter((l) => l === 'caisse_du_client').length).toBe(lecturesAvant + 1)
    // Les lignes repartent vides.
    expect((screen.getByLabelText('Montant, ligne 1') as HTMLInputElement).value).toBe('')
    expect(screen.queryByLabelText('Quoi, ligne 4')).toBeNull()
  })

  // PRAT-Q3 (A), 02/12/2026 : une ligne tapée et pas encore partie fait demander le navigateur avant de quitter la page ; rien
  // n'est stocké. Vides, ou repliées vides, les lignes ne retiennent rien.
  it('une ligne tapée : quitter la page se fait demander ; vidée, plus rien', async () => {
    await monter()
    const quitter = () => {
      const e = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(quitter()).toBe(false)
    ouvrirLeMois()
    expect(quitter()).toBe(false)
    fireEvent.change(screen.getByLabelText('Montant, ligne 2'), { target: { value: '12' } })
    expect(quitter()).toBe(true)
    fireEvent.change(screen.getByLabelText('Montant, ligne 2'), { target: { value: '' } })
    expect(quitter()).toBe(false)
    expect(Object.keys(localStorage)).toEqual([])
    expect(Object.keys(sessionStorage)).toEqual([])
  })

  it('les refus de la base, avant le clic, nommés par leur rang et leur jour ; la caisse jugée à la fin', async () => {
    await monter()
    ouvrirLeMois()
    const refus = () => screen.getByRole('alert').textContent?.replace(/\s€/g, ' €')
    ligneDuMois(1, 'recette', '2026-10-20', '10')
    ligneDuMois(2, 'prelevement', '2026-10-21', '500')
    expect(refus()).toBe('La caisse serait négative le 21/10/2026 (−440,00 €) : saisis d’abord les recettes en espèces qui précèdent ce jour.'.replace(/’/g, '\''))
    expect(enregistrerLeMois().disabled).toBe(true)
    ligneDuMois(2, 'apport', '2026-12-01', '5')
    expect(refus()).toBe('Opération n° 2, du 01/12/2026 : Une opération de caisse ne se date pas dans l\'avenir : nous sommes le 02/11/2026.')
    ligneDuMois(2, 'apport', '2025-10-01', '5')
    expect(refus()).toBe('Opération n° 2, du 01/10/2025 : Choisis une date de 2026 : la caisse affichée est celle de 2026. Pour une autre année, change l’année en haut.')
    ligneDuMois(2, 'apport', '2026-10-21', '10,005')
    expect(refus()).toBe('Opération n° 2, du 21/10/2026 : Le montant d\'une opération de caisse est au centime.')
    // Le rang que le refus nomme se lit sur la ligne elle-même (banc, 360 px, 18/12/2026 : repliée en fiche, la ligne ne le montrait
    // nulle part), et la liste « Quoi » passe sous son libellé, à toute la largeur de la fiche, où « Recettes en espèces du jour »
    // tient sans se couper.
    const ligne2 = screen.getByLabelText('Montant, ligne 2').closest('tr')!
    expect(ligne2.querySelector('td[data-libelle="Opération n°"]')?.textContent).toBe('2')
    expect(screen.getByLabelText('Quoi, ligne 2').closest('td')?.classList.contains('champ-sous-son-libelle')).toBe(true)
    ligneDuMois(2, 'apport', '2026-10-21', 'dix')
    expect(refus()).toMatch(/^Opération n° 2 : Le montant n’est pas un nombre/)
    expect(enregistrerLeMois().disabled).toBe(true)
    // Rien n'est parti.
    expect(faux.ecritures).toEqual([])
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
  })

  it('ne part pas sans la confirmation', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    ouvrirLeMois()
    ligneDuMois(1, 'apport', '2026-10-20', '100')
    await act(async () => { fireEvent.click(enregistrerLeMois()) })
    expect(faux.ecritures).toEqual([])
    expect((screen.getByLabelText('Montant, ligne 1') as HTMLInputElement).value).toBe('100')
  })

  it('dit le refus de la base après le clic, garde les lignes, et relit', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.refusRpc = 'Opération n° 1, du 20/10/2026 : Des espèces d\'une facture de ce jour ont été enregistrées depuis ta lecture : relis ta caisse.'
    ouvrirLeMois()
    ligneDuMois(1, 'recette', '2026-10-20', '100')
    const lecturesAvant = faux.lectures.filter((l) => l === 'caisse_du_client').length
    await act(async () => { fireEvent.click(enregistrerLeMois()) })
    expect((await screen.findByRole('alert')).textContent).toBe('Ton mois n’a pas été enregistré (rien n’est écrit : tout part ensemble, '
      + 'ou rien) : Opération n° 1, du 20/10/2026 : Des espèces d\'une facture de ce jour ont été enregistrées depuis ta lecture : relis ta caisse.')
    expect((screen.getByLabelText('Montant, ligne 1') as HTMLInputElement).value).toBe('100')
    expect(faux.lectures.filter((l) => l === 'caisse_du_client').length).toBe(lecturesAvant + 1)
  })

  // UNE CONNEXION COUPÉE (relecture adverse de l'espace du praticien, 12/12/2026). Au téléphone, l'écriture partie sans réponse
  // disait « Ton mois n’a pas été enregistré (rien n’est écrit…) : TypeError: Load failed » — de l'anglais, et une affirmation
  // fausse : la base a peut-être écrit, et renvoyer doublerait les recettes. Puis la relecture, ratée elle aussi, remplaçait
  // l'écran par « Ta caisse ne s’affiche pas… Recharge la page » : le message disparaissait, et recharger perdait les lignes.
  it('une connexion coupée : dit que le mois est peut-être parti, le garde dit, et relit la caisse sans perdre les lignes', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.coupureRpc = true
    faux.coupeApresEcriture = true
    ouvrirLeMois()
    ligneDuMois(1, 'recette', '2026-10-20', '100')
    await act(async () => { fireEvent.click(enregistrerLeMois()) })
    const echec = await screen.findByText(/Ta caisse ne s’affiche pas/)
    // La phrase s'accorde au bouton qui la suit (relecture de « Mes pièces », 12/12/2026, A3) ; recharger, en second recours.
    expect(echec.textContent).toMatch(/rien ne t’est montré ni proposé\. Relis ta caisse ; si elle ne s’affiche toujours pas, recharge la page\.$/)
    const alerte = screen.getByRole('alert')
    expect(alerte.textContent).toBe(`${GESTE_PEUT_ETRE_ENREGISTRE.charAt(0).toUpperCase()}${GESTE_PEUT_ETRE_ENREGISTRE.slice(1)}.`)
    expect(alerte.textContent).not.toMatch(/Load failed|rien n’est écrit/)
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
    // Le réseau revenu : la caisse se relit d'un geste, et la ligne tapée est toujours là.
    faux.lecturesCoupees = false
    faux.coupureRpc = false
    await act(async () => { fireEvent.click(bouton('Relire ma caisse')) })
    await screen.findByText(/Novembre 2026/)
    expect((screen.getByLabelText('Montant, ligne 1') as HTMLInputElement).value).toBe('100')
  })

  // CAISSE-COUPE-Q1 (A), COUP-Q2 (A), 14/12/2026 : la caisse relue tranche. Le mois y est — la saisie se vide, c'est enregistré ;
  // il n'y est pas — la saisie reste, et l'on peut renvoyer.
  it('une coupure dont la relecture retrouve le mois : la saisie se vide et l’écran dit que c’est enregistré', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.coupureRpc = true
    faux.ecritAvantCoupure = true
    // La caisse que la base rendra après l'écriture : le 20 octobre porte la recette envoyée.
    faux.jours = {
      2026: [
        jour({ jour: '2026-01-01', report: 50, solde: 50 }),
        jour({ jour: '2026-10-20', operations: 100, solde: 150 }),
        jour({ jour: '2026-11-01', operations: 70, especes_des_factures: 20, encaissements_du_jour: ['e1'], solde: 240 }),
      ],
    }
    ouvrirLeMois()
    ligneDuMois(1, 'recette', '2026-10-20', '100')
    await act(async () => { fireEvent.click(enregistrerLeMois()) })
    expect((await screen.findByText(/ta caisse relue le montre : c’est enregistré\./)).textContent).toMatch(/^Enregistrée : 1 opération\./)
    expect(screen.queryByRole('alert')).toBeNull()
    expect((screen.getByLabelText('Montant, ligne 1') as HTMLInputElement).value).toBe('')
  })

  it('une coupure dont la relecture entière ne montre pas le mois : la saisie reste, et l’on peut la renvoyer', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.coupureRpc = true
    ouvrirLeMois()
    ligneDuMois(1, 'recette', '2026-10-20', '100')
    await act(async () => { fireEvent.click(enregistrerLeMois()) })
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(GESTE_ABSENT_APRES_LA_COUPURE))
    expect((screen.getByLabelText('Montant, ligne 1') as HTMLInputElement).value).toBe('100')
  })

  it('une lecture partielle, une année figée ou une saisie fermée : la saisie d’un mois ne s’offre pas', async () => {
    faux.muetApres = { operations_caisse: 1 }
    const { unmount } = render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    await screen.findByText(/Tes opérations de caisse n'ont pas pu être affichées en entier/)
    sansBouton('Saisir un mois…')
    unmount()
    poser()
    faux.dossier = { ...faux.dossier, mode_comptable: 'engagement' }
    await monter()
    sansBouton('Saisir un mois…')
    expect(faux.ecritures).toEqual([])
  })
})

// RELECTURE ADVERSE DU CÂBLAGE (lot 1212-66, 12/12/2026).
describe('relecture adverse du câblage : la relecture, l’issue d’un geste', () => {
  async function relacherTout() {
    for (let i = 0; i < 20 && faux.lecturesEnAttente.length > 0; i++) {
      await act(async () => { for (const r of faux.lecturesEnAttente.splice(0)) r() })
    }
  }

  // « Relire ma caisse » ne passait pas par le même numéro que la lecture de l'effet : relancée, puis l'année changée, la relecture
  // de l'année quittée revenait APRÈS celle de la nouvelle et l'écrasait — l'écran restait sur « Chargement… », sans recours.
  it('« Relire ma caisse » puis une autre année : la relecture de l’année quittée n’écrit plus par-dessus', async () => {
    const droits = faux.droits
    faux.droits = []
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    await screen.findByText(/Ta caisse ne s’affiche pas/)
    faux.droits = droits
    faux.retenirLectures = true
    await act(async () => { fireEvent.click(bouton('Relire ma caisse')) })
    const relectureDe2026 = faux.lecturesEnAttente.splice(0)
    expect(relectureDe2026.length).toBeGreaterThan(0)
    await act(async () => { fireEvent.change(screen.getByLabelText('Année'), { target: { value: '2025' } }) })
    await relacherTout()
    await screen.findByText(/Décembre 2025/)
    await act(async () => { for (const r of relectureDe2026) r() })
    await relacherTout()
    expect(screen.queryByText('Chargement…')).toBeNull()
    expect(screen.getByText(/Décembre 2025/)).toBeTruthy()
  })

  // Un geste réussi dont la relecture rate (le réseau tombé juste après) : l'écran de l'échec disait « Enregistré : … » en rouge,
  // sous `role="alert"` — un succès annoncé comme une erreur.
  it('un geste réussi dont la relecture rate : le succès ne se dit pas comme une erreur', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockImplementation(() => { faux.lecturesCoupees = true; return true })
    remplir('apport', '2026-11-02', '10')
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    await screen.findByText(/Ta caisse ne s’affiche pas/)
    expect(faux.ecritures.map((e) => e.nom)).toEqual(['enregistrer_operation_caisse'])
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('status').textContent).toMatch(/^Enregistré : /)
  })

  // La case « Caisse » retirée pendant le geste : la relecture rend « sans caisse », et le refus de la base disparaissait avec le
  // formulaire — le praticien ne savait pas que sa saisie n'était pas partie.
  it('la case retirée pendant le geste : le refus reste dit sous la phrase « sans caisse »', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockImplementation(() => {
      faux.droits = { ...(faux.droits as Record<string, unknown>), caisse: false }
      return true
    })
    faux.refusRpc = 'Accès refusé à la caisse de ce dossier.'
    remplir('apport', '2026-11-02', '10')
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    await screen.findByText(/Ton cabinet n’a pas ouvert « Ma caisse »/)
    expect(screen.getByRole('alert').textContent).toMatch(/^Ta saisie n’a pas été enregistrée : /)
  })
})

// Parcours du praticien à 390 px (18/12/2026) : la recette du jour se saisissait en retapant la date, et le formulaire tombait
// sous le tableau du mois, des écrans plus bas.
describe('la recette du jour', () => {
  const jourSaisi = () => (screen.getByLabelText('Jour') as HTMLInputElement).value

  it('sur le mois en cours, le jour est proposé à aujourd’hui', async () => {
    await monter()
    expect(jourSaisi()).toBe('2026-11-02')
  })

  it('à 23 h 30 UTC le 2 novembre, le jour proposé est déjà le 3, celui de Paris', async () => {
    vi.setSystemTime(new Date('2026-11-02T23:30:00Z'))
    await monter()
    expect(jourSaisi()).toBe('2026-11-03')
  })

  // Relecture adverse du 18/12/2026 : le jour proposé se figeait au montage. La page restée ouverte passé minuit (le téléphone
  // posé, l'application reprise le lendemain sans rechargement) proposait la veille, et l'enregistrement suivant gardait ce jour.
  it('passé minuit, la page restée ouverte propose le nouveau jour, pas la veille', async () => {
    vi.setSystemTime(new Date('2026-11-02T22:59:00Z'))
    await monter()
    expect(jourSaisi()).toBe('2026-11-02')
    vi.setSystemTime(new Date('2026-11-02T23:01:00Z'))
    fireEvent.change(screen.getByLabelText('Montant (€)'), { target: { value: '45' } })
    expect(jourSaisi()).toBe('2026-11-03')
  })

  it('passé minuit au changement de mois, le jour proposé suit le mois affiché', async () => {
    vi.setSystemTime(new Date('2026-11-30T22:59:00Z'))
    await monter()
    expect(jourSaisi()).toBe('2026-11-30')
    vi.setSystemTime(new Date('2026-11-30T23:01:00Z'))
    fireEvent.change(screen.getByLabelText('Montant (€)'), { target: { value: '45' } })
    expect((screen.getByLabelText('Mois') as HTMLSelectElement).value).toBe('12')
    expect(jourSaisi()).toBe('2026-12-01')
  })

  // Passage d'année (19/12/2026) : l'année affichée se rangeait au montage. Ouverte le 31 décembre et reprise passé minuit, la
  // page restait sur décembre de l'année finie, sans jour proposé.
  it('passé minuit le 31 décembre, la page restée ouverte passe à janvier de la nouvelle année et y propose le jour', async () => {
    vi.setSystemTime(new Date('2026-12-31T22:50:00Z'))
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    await screen.findByText(/Décembre 2026/)
    expect(jourSaisi()).toBe('2026-12-31')
    vi.setSystemTime(new Date('2026-12-31T23:10:00Z'))
    fireEvent.change(screen.getByLabelText('Montant (€)'), { target: { value: '45' } })
    await screen.findByText(/Janvier 2027/)
    expect((screen.getByLabelText('Année') as HTMLSelectElement).value).toBe('2027')
    expect((screen.getByLabelText('Mois') as HTMLSelectElement).value).toBe('1')
    expect(jourSaisi()).toBe('2027-01-01')
  })

  it('une année choisie par le praticien ne bouge pas passé minuit le 31 décembre', async () => {
    vi.setSystemTime(new Date('2026-12-31T22:50:00Z'))
    render(<MemoryRouter><ClientCaisse /></MemoryRouter>)
    await screen.findByText(/Décembre 2026/)
    fireEvent.change(screen.getByLabelText('Année'), { target: { value: '2026' } })
    vi.setSystemTime(new Date('2026-12-31T23:10:00Z'))
    fireEvent.change(screen.getByLabelText('Montant (€)'), { target: { value: '45' } })
    expect((screen.getByLabelText('Année') as HTMLSelectElement).value).toBe('2026')
    expect(screen.getByText(/Décembre 2026/)).toBeTruthy()
  })

  it('un jour proposé ne suit pas un autre mois : il n’y propose rien, et revient avec le mois en cours', async () => {
    await monter()
    fireEvent.change(screen.getByLabelText('Mois'), { target: { value: '10' } })
    expect(jourSaisi()).toBe('')
    fireEvent.change(screen.getByLabelText('Mois'), { target: { value: '11' } })
    expect(jourSaisi()).toBe('2026-11-02')
  })

  it('un jour choisi par le praticien ne bouge pas, ni passé minuit ni au changement de mois', async () => {
    vi.setSystemTime(new Date('2026-11-02T22:59:00Z'))
    await monter()
    fireEvent.change(screen.getByLabelText('Jour'), { target: { value: '2026-11-01' } })
    vi.setSystemTime(new Date('2026-11-02T23:01:00Z'))
    fireEvent.change(screen.getByLabelText('Montant (€)'), { target: { value: '45' } })
    expect(jourSaisi()).toBe('2026-11-01')
    fireEvent.change(screen.getByLabelText('Mois'), { target: { value: '10' } })
    expect(jourSaisi()).toBe('2026-11-01')
  })

  it('une autre année ne propose rien ; revenir au mois en cours le repropose', async () => {
    faux.jours[2025] = [jour({ jour: '2025-12-31', operations: 50, solde: 50 })]
    faux.operations = [...faux.operations, operation({ id: 'o1', date: '2025-12-31', montant: 50 })]
    await monter()
    fireEvent.change(screen.getByLabelText('Année'), { target: { value: '2025' } })
    await screen.findByText(/Décembre 2025/)
    expect(jourSaisi()).toBe('')
    fireEvent.change(screen.getByLabelText('Année'), { target: { value: '2026' } })
    await screen.findByText(/Novembre 2026/)
    expect(jourSaisi()).toBe('2026-11-02')
    // Un jour vidé, puis un autre mois et le retour au mois en cours : aujourd'hui revient.
    fireEvent.change(screen.getByLabelText('Jour'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Mois'), { target: { value: '10' } })
    expect(jourSaisi()).toBe('')
    fireEvent.change(screen.getByLabelText('Mois'), { target: { value: '11' } })
    expect(jourSaisi()).toBe('2026-11-02')
  })

  it('le montant seul suffit, et la confirmation reste : rien ne part sans elle', async () => {
    await monter()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.change(screen.getByLabelText('Montant (€)'), { target: { value: '45' } })
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(/^Enregistrer une recette du 02\/11\/2026 de 45,00\s€ \?/)
    expect(faux.ecritures).toEqual([])
  })

  it('un bouton au-dessus du tableau du mois mène au formulaire et donne la main au montant', async () => {
    const defiler = vi.fn()
    const avant = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = defiler
    try {
      await monter()
      const acces = bouton('Saisir dans ta caisse')
      // Avant le tableau du mois, dans l'ordre de la page.
      expect(acces.compareDocumentPosition(screen.getAllByRole('table')[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      fireEvent.click(acces)
      expect(defiler).toHaveBeenCalledWith({ block: 'start' })
      expect(document.activeElement).toBe(screen.getByLabelText('Montant (€)'))
      expect(faux.ecritures).toEqual([])
    } finally {
      Element.prototype.scrollIntoView = avant
    }
  })

  it('sans geste offert, pas de bouton vers la saisie', async () => {
    faux.jours[2026] = faux.jours[2026].map((j) => ({ ...j, fige: true }))
    await monter()
    sansBouton('Saisir dans ta caisse')
  })
})

// Parcours du praticien à 390 px (18/12/2026) : le titre « Saisir un mois » redisait son bouton « Saisir un mois… », juste à côté.
it('le titre de la saisie de plusieurs jours ne redit pas son bouton', async () => {
  await monter()
  expect(screen.getByRole('heading', { name: 'Plusieurs jours d’un coup' })).toBeTruthy()
  expect(screen.queryByRole('heading', { name: /Saisir un mois/ })).toBeNull()
  expect(bouton('Saisir un mois…')).toBeTruthy()
})

// Filet du 01/01/2027 — « Ma caisse » (lot filet2-G14, filet-caisse-client#1) : la tête « Au <jour> » compte le jour de la borne
// quand il porte un mouvement — la recette que le praticien vient de saisir aujourd'hui, et le 31/12 d'une année passée.
describe('Filet du 01/01/2027 — la tête de « Ma caisse » au jour de la borne', () => {
  it('le jour même : la recette du jour entre dans le solde « Au <aujourd’hui> »', async () => {
    // 140 € au soir du 01/11, une recette de 25 € le 02/11 : 165 €.
    faux.operations.push(operation({ id: 'o9', date: '2026-11-02', montant: 25, cree_le: '2026-11-02T09:00:00Z' }))
    faux.jours[2026].push(jour({ jour: '2026-11-02', operations: 25, solde: 165 }))
    await monter()
    expect(screen.getByText(/Au 02\/11\/2026/).textContent).toMatch(/^Au 02\/11\/2026 : 165,00\s€ · à la fin de novembre 2026 : 165,00\s€$/)
    expect(screen.queryByTestId('solde-non-explique')).toBeNull()
  })

  it('une année passée : le solde « Au 31/12 » et « à la fin de décembre » comptent le 31/12', async () => {
    faux.jours[2025] = [jour({ jour: '2025-12-31', operations: 50, solde: 50 })]
    faux.operations = [...faux.operations, operation({ id: 'o1', date: '2025-12-31', montant: 50 })]
    await monter()
    fireEvent.change(screen.getByLabelText('Année'), { target: { value: '2025' } })
    await screen.findByText(/Décembre 2025/)
    expect(screen.getByText(/Au 31\/12\/2025/).textContent).toMatch(/^Au 31\/12\/2025 : 50,00\s€ · à la fin de décembre 2025 : 50,00\s€$/)
  })
})
