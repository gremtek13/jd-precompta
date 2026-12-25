import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientUpload from './ClientUpload'
import { motsDuCabinet } from '../lib/espaceVentes'
import type { JourDeLaCaisseDuClient, OperationDuClient } from '../lib/caisseClient'
import { GESTE_PEUT_ETRE_ENREGISTRE } from '../lib/caisseClient'
import type { Piece } from '../lib/types'

// « MES PIÈCES » ET LE PAIEMENT D'UNE PIÈCE PAR LA CAISSE (espace client, ligne 26.6, étape C12b ; CAISSE2-Q4, (A)). Ce que ces
// cas gardent, et qu'aucun calcul pur ne voit :
//  1. sans la case « Caisse », « Mes pièces » est celle d'hier : rien de la caisse ne se lit ni ne s'affiche ;
//  2. avec elle, rien n'est offert avant le retour de la caisse, ni sur une caisse lue en partie, ni sur des pièces lues en
//     partie ; la case relue à la base sans « Caisse » ne montre rien ;
//  3. le montant de la pièce ne s'affiche JAMAIS ; le sens des espèces vient de la pièce ; les refus se disent avant le clic ;
//  4. le paiement par sa fonction seule, après une confirmation qui nomme ce qui part, sous UN verrou relâché après la
//     relecture : deux clics dans le même `act`, un seul appel ; le refus de la base, aux mots du client, après le clic ;
//  5. « par toi » sur ses seules saisies, « Retirer » sur elles seules ;
//  5b. UN verrou pour « Mes pièces » entière : tant qu'un paiement n'est pas relu, le geste d'une autre pièce est retenu (bouton
//     désactivé, clic sans effet même avant le rendu), et un seul appel part ; un paiement plus ancien que la caisse lue dit
//     au praticien de s'adresser au cabinet au lieu d'un faux motif ;
//  6. aucune forme du cabinet dans ce qui s'affiche (`motsDuCabinet`).
// Le faux client APPLIQUE les filtres (src/test/filtresPostgrest.ts). Données FICTIVES.

const MOI = 'u-client'

const faux = vi.hoisted(() => ({
  avecCaisse: true,
  // Les cases « Achats » et « Dossier » sur la société affichée : « Mes pièces » lit alors les factures d'achat que le relevé
  // règle (COURSES2-Q1, `achats_regles_par_le_releve`) ; sans elles, rien ne se lit.
  avecAchats: false,
  reglees: [] as unknown,
  reglementsRefuses: false,
  retenirReglements: false,
  reglementsEnAttente: [] as (() => void)[],
  droits: {} as unknown,
  pieces: [] as Record<string, unknown>[],
  operations: [] as Record<string, unknown>[],
  jours: {} as Record<number, Record<string, unknown>[]>,
  muetApres: {} as Record<string, number>,
  retenirCaisse: false,
  retenirPieces: false,
  caisseEnAttente: [] as (() => void)[],
  retenirRpc: false,
  rpcEnAttente: [] as (() => void)[],
  refusRpc: null as string | null,
  // Posé, l'écriture qui suit coupe aussi les lectures de la caisse (le réseau absent à la relecture, 12/12/2026).
  coupeApresEcriture: false,
  lecturesCoupees: false,
  ecritures: [] as { nom: string; args: Record<string, unknown> }[],
  lectures: [] as string[],
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    dossierActifId: 'd1',
    session: { user: { id: 'u-client' }, access_token: 'jeton-fictif' },
    droitsParDossier: { d1: { ventes: false, banque: false, caisse: faux.avecCaisse, achats: faux.avecAchats, dossier: faux.avecAchats } },
  }),
}))

// B6c (297) : la portée des lectures — la case « Dossier » relue à la base — se joue dans ClientHome.lecturesResserrees.test.tsx
// et ClientUpload.lecturesResserrees.test.tsx ; ici, celle d'un accès « Dossier », comme chaque accès de la production.
vi.mock('../lib/lecturesDuClientLecture', async (importOriginal) => {
  const DOSSIER_ENTIER = { etat: 'dossier' as const }
  return { ...await importOriginal<typeof import('../lib/lecturesDuClientLecture')>(), usePorteeDesLectures: () => DOSSIER_ENTIER }
})

vi.mock('../lib/depot', () => ({ deposerFichier: vi.fn() }))

vi.mock('../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn } = await import('../test/filtresPostgrest')
  const { couvertureDe } = await import('../test/couvertureDuReleve')
  const LECTURES_DE_LA_CAISSE = new Set(['droits_sur_le_dossier', 'caisse_du_client', 'operations_caisse', 'dossiers-caisse'])
  const attendre = (nom: string) => (faux.retenirPieces && nom === 'pieces' ? new Promise<void>(() => {})
    : faux.retenirCaisse && LECTURES_DE_LA_CAISSE.has(nom)
      ? new Promise<void>((r) => { faux.caisseEnAttente.push(r) }) : Promise.resolve())
  function chaine(nom: string, lignes: () => Record<string, unknown>[]) {
    const predicats: ((l: Record<string, unknown>) => boolean)[] = []
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    let colonnes = ''
    const reponse = () => {
      faux.lectures.push(nom)
      const toutes = filtrer(lignes(), predicats)
      return { data: toutes.slice(debut, Math.min(fin + 1, toutes.length, faux.muetApres[nom] ?? Infinity)), error: null, count: toutes.length }
    }
    const c: Record<string, unknown> = {
      select: (cols?: string) => { colonnes = cols ?? ''; return c },
      eq: (col: string, v: unknown) => { predicats.push(predicatEq(col, v)); return c },
      in: (col: string, v: unknown[]) => { predicats.push(predicatIn(col, v)); return c },
      not: () => c, gte: () => c, lte: () => c, is: () => c,
      order: () => c,
      range: (d: number, f: number) => { debut = d; fin = f; return c },
      maybeSingle: () => {
        // Le dossier de la caisse (ses colonnes de la caisse) se retient avec elle ; l'adresse de collecte, non.
        const cle = nom === 'dossiers' && colonnes.includes('statut_tva') ? 'dossiers-caisse' : nom
        return attendre(cle).then(() => ({ data: reponse().data[0] ?? null, error: null }))
      },
      then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => attendre(nom).then(reponse).then(suite, echec),
    }
    return c
  }
  const DOSSIER = { id: 'd1', code_email: null, statut_tva: 'exonere', mode_comptable: 'tresorerie', assujetti_tva: false, categorie_recettes_client: null }
  return {
    supabase: {
      rpc: (nom: string, args: Record<string, unknown>) => {
        if (nom === 'droits_sur_le_dossier') {
          faux.lectures.push(nom)
          const coupure = { message: 'TypeError: Load failed', details: 'TypeError: Load failed', hint: '', code: '' }
          return attendre(nom).then(() => (faux.lecturesCoupees ? { data: null, error: coupure } : { data: faux.droits, error: null }))
        }
        if (nom === 'caisse_du_client') return chaine('caisse_du_client', () => faux.jours[args.p_annee as number] ?? [])
        if (nom === 'couverture_du_releve') return Promise.resolve({ data: couvertureDe([]), error: null })
        if (nom === 'pieces_jointes_ecartees_du_client') return Promise.resolve({ data: [], error: null })
        // Les pièces que la caisse du client ne règle pas (A8Q5Q3Q2Q2-Q1, en production depuis le 16/11/2026) : une lecture,
        // aucune ici (ClientUpload.especesHorsDesReprises.test.tsx les joue).
        if (nom === 'pieces_hors_de_la_caisse_du_client') return Promise.resolve({ data: [], error: null })
        // Les factures d'achat que le relevé règle (COURSES2-Q1) : des identifiants, ou le refus de la fonction.
        if (nom === 'achats_regles_par_le_releve') {
          faux.lectures.push(nom)
          const repondre = () => (faux.reglementsRefuses
            ? { data: null, error: { message: 'Accès refusé à ce dossier.', code: '42501' } } : { data: faux.reglees, error: null })
          if (faux.retenirReglements) return new Promise((r) => { faux.reglementsEnAttente.push(() => r(repondre())) })
          return Promise.resolve(repondre())
        }
        // Les honoraires que le cabinet a déposés (ligne 47, LM8, en production depuis le 12/11/2026) : une lecture, aucun ici
        // (ClientUpload.honoraires.test.tsx les joue).
        if (nom === 'honoraires_deposes_au_dossier') return Promise.resolve({ data: [], error: null, count: 0 })
        faux.ecritures.push({ nom, args })
        if (faux.coupeApresEcriture) faux.lecturesCoupees = true
        const repondre = () => (faux.refusRpc ? { data: null, error: { message: faux.refusRpc, code: '22023' } } : { data: { id: 'neuf' }, error: null })
        if (faux.retenirRpc) return new Promise((r) => { faux.rpcEnAttente.push(() => r(repondre())) })
        return Promise.resolve(repondre())
      },
      from: (table: string) => {
        if (table === 'dossiers') return chaine(table, () => [DOSSIER])
        if (table === 'pieces') return chaine(table, () => faux.pieces)
        if (table === 'operations_caisse') return chaine(table, () => faux.operations)
        return chaine(table, () => [])
      },
    },
  }
})

const piece = (o: Partial<Piece>): Record<string, unknown> => ({
  id: 'p1', dossier_id: 'd1', nom_fichier: 'facture-fournisseur.pdf', type_piece: 'achat', statut: 'a_valider', montant_ttc: 123.45,
  devise: 'EUR', facture_id: null, created_at: '2026-03-05T09:00:00Z', ...o,
})
const operation = (o: Partial<OperationDuClient>): Record<string, unknown> => ({
  id: 'o1', dossier_id: 'd1', genre: 'paiement', date: '2026-03-12', montant: -80, categorie_id: null, taux_tva: null,
  encaissements_du_jour: null, piece_id: 'p1', origine: 'client', remplace_id: null, cree_le: '2026-03-12T10:00:00Z',
  cree_par: MOI, retire_le: null, ...o,
})
const jour = (o: Partial<JourDeLaCaisseDuClient>): Record<string, unknown> => ({
  jour: '2025-01-01', report: 0, ouverture: 0, operations: 0, releve: 0, especes_des_factures: 0, encaissements_du_jour: [],
  solde: 0, fige: false, ...o,
})

// Trois pièces : un achat (sans paiement), une vente, une note de frais ; une caisse de 100 € reportés au 1er janvier 2025.
function poser() {
  faux.avecCaisse = true
  faux.avecAchats = false
  faux.reglees = []
  faux.reglementsRefuses = false
  faux.retenirReglements = false
  faux.reglementsEnAttente = []
  faux.droits = { cabinet: false, membre: true, ventes: false, banque: false, caisse: true }
  faux.pieces = [
    piece({}),
    piece({ id: 'p2', nom_fichier: 'note-honoraires.pdf', type_piece: 'vente', montant_ttc: 67.89, created_at: '2026-03-04T09:00:00Z' }),
    piece({ id: 'p3', nom_fichier: 'ticket.jpg', type_piece: 'note_frais', created_at: '2026-03-03T09:00:00Z' }),
  ]
  faux.operations = []
  faux.jours = { 2025: [jour({ report: 100, solde: 100 })], 2026: [] }
  faux.muetApres = {}
  faux.retenirPieces = false
  faux.retenirCaisse = false
  faux.caisseEnAttente = []
  faux.retenirRpc = false
  faux.rpcEnAttente = []
  faux.refusRpc = null
  faux.coupeApresEcriture = false
  faux.lecturesCoupees = false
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

const ligneDe = (fichier: string) => screen.getByText(fichier).closest('tr') as HTMLElement
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const sansBouton = (nom: string | RegExp) => expect(screen.queryByRole('button', { name: nom })).toBeNull()

async function monter() {
  render(<MemoryRouter><ClientUpload /></MemoryRouter>)
  await screen.findByText('facture-fournisseur.pdf')
}

async function ouvrirEtRemplir(geste: string, date: string, montant: string) {
  fireEvent.click(await within(ligneDe('facture-fournisseur.pdf')).findByRole('button', { name: geste }))
  fireEvent.change(screen.getByLabelText('Jour où tu as payé'), { target: { value: date } })
  fireEvent.change(screen.getByLabelText('Montant de tes espèces (€)'), { target: { value: montant } })
}

describe('sans la case « Caisse »', () => {
  it('« Mes pièces » est celle d’hier : rien de la caisse ne se lit ni ne s’affiche', async () => {
    faux.avecCaisse = false
    await monter()
    // « Gestes » sans la caisse aussi : « Voir » s'y tient depuis le 16/11/2026.
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Fichier', 'Déposé le', 'Statut', 'Gestes'])
    expect(screen.queryByText(/espèces/i)).toBeNull()
    expect(faux.lectures.filter((l) => ['droits_sur_le_dossier', 'caisse_du_client', 'operations_caisse'].includes(l))).toEqual([])
    expect(screen.getAllByRole('button', { name: '+ Préciser pour mon cabinet' })).toHaveLength(3)
  })
})

describe('avec la case « Caisse »', () => {
  it('rien n’est offert avant le retour de la caisse ; puis le geste, sur un achat et une vente, jamais sur une note de frais', async () => {
    faux.retenirCaisse = true
    await monter()
    sansBouton(/espèces/)
    faux.retenirCaisse = false
    await act(async () => { for (const r of faux.caisseEnAttente.splice(0)) r() })
    await act(async () => { for (const r of faux.caisseEnAttente.splice(0)) r() })
    await within(ligneDe('facture-fournisseur.pdf')).findByRole('button', { name: 'Je l’ai payée en espèces' })
    expect(within(ligneDe('note-honoraires.pdf')).getByRole('button', { name: 'Je l’ai encaissée en espèces' })).toBeTruthy()
    expect(within(ligneDe('ticket.jpg')).queryByRole('button', { name: /espèces/i })).toBeNull()
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Fichier', 'Déposé le', 'Statut', 'Gestes'])
  })

  it('la case relue à la base sans « Caisse » : la phrase, aucun geste', async () => {
    faux.droits = { cabinet: false, membre: true, ventes: false, banque: false, caisse: false }
    await monter()
    await screen.findByText(/Ton cabinet n’a pas ouvert « Caisse » dans ton espace pour cette société/)
    sansBouton(/espèces/)
  })

  it('une caisse lue en partie : la phrase, ni paiement dit ni geste', async () => {
    faux.operations = [operation({})]
    faux.jours = { 2025: [jour({ report: 100, solde: 100 })], 2026: [jour({ jour: '2026-03-12', operations: -80, solde: 20 })] }
    faux.muetApres = { operations_caisse: 0 }
    await monter()
    const phrase = await screen.findByText(/Ta caisse n’a pas pu être lue en entier/)
    // Le motif de la lecture en infobulle, jamais dans le texte lu (PRAT-Q1 (A), 02/12/2026).
    const motif = phrase.getAttribute('title')
    expect(motif).toBeTruthy()
    expect(document.body.textContent).not.toContain(motif)
    sansBouton(/espèces/)
    expect(screen.queryByText(/Payée en espèces le/)).toBeNull()
  })

  // PRAT2 (02/12/2026) : des pièces pas encore revenues ne sont pas des pièces lues en partie — aucun échec affirmé pendant le
  // chargement, et aucun geste non plus (la caisse lue, elle).
  it('des pièces pas encore revenues : ni la phrase d’échec, ni un geste', async () => {
    faux.retenirPieces = true
    render(<MemoryRouter><ClientUpload /></MemoryRouter>)
    await waitFor(() => expect(faux.lectures).toContain('operations_caisse'))
    await new Promise((r) => setTimeout(r, 30))
    expect(screen.queryByText(/Tes pièces n’ont pas pu être lues en entier/)).toBeNull()
    sansBouton(/espèces/)
  })

  it('des pièces lues en partie : la raison, aucun geste', async () => {
    faux.muetApres = { pieces: 2 }
    render(<MemoryRouter><ClientUpload /></MemoryRouter>)
    await screen.findByText(/Tes pièces n’ont pas pu être lues en entier : aucun paiement en espèces ne t’est proposé/)
    sansBouton(/espèces/)
  })

  it('paie un achat : la confirmation nomme ce qui part, un seul appel pour deux clics, puis la relecture ; jamais le montant de la pièce', async () => {
    await monter()
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await ouvrirEtRemplir('Je l’ai payée en espèces', '2026-03-12', '80')
    const lecturesAvant = faux.lectures.filter((l) => l === 'operations_caisse').length
    faux.retenirRpc = true
    await act(async () => {
      fireEvent.click(bouton('Enregistrer'))
      fireEvent.click(bouton('Enregistrer'))
    })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(/^Payer en espèces de ta caisse la pièce déposée le 05\/03\/2026 : 80,00\s€ sortis le 12\/03\/2026 \? Ta caisse du 12\/03\/2026 passera à 20,00\s€\./)
    expect(faux.ecritures).toEqual([{
      nom: 'regler_piece_par_la_caisse', args: { p_dossier_id: 'd1', p_piece_id: 'p1', p_date: '2026-03-12', p_montant: -80 },
    }])
    // Pendant l'écriture, le bouton est retenu ; le verrou ne se relâche qu'après la relecture.
    expect((screen.getByRole('button', { name: 'Écriture…' }) as HTMLButtonElement).disabled).toBe(true)
    faux.operations = [operation({})]
    faux.jours = { 2025: [jour({ report: 100, solde: 100 })], 2026: [jour({ jour: '2026-03-12', operations: -80, solde: 20 })] }
    // La base a écrit ; la relecture est retenue : le verrou tient tant qu'elle n'est pas revenue.
    faux.retenirCaisse = true
    await act(async () => { for (const r of faux.rpcEnAttente.splice(0)) r() })
    await screen.findByText(/^Enregistré : la pièce déposée le 05\/03\/2026, payée en espèces le 12\/03\/2026, 80,00\s€\.$/)
    expect((screen.getByRole('button', { name: 'Écriture…' }) as HTMLButtonElement).disabled).toBe(true)
    faux.retenirCaisse = false
    await act(async () => { for (const r of faux.caisseEnAttente.splice(0)) r() })
    await act(async () => { for (const r of faux.caisseEnAttente.splice(0)) r() })
    await screen.findByRole('button', { name: 'Enregistrer' })
    expect(faux.lectures.filter((l) => l === 'operations_caisse').length).toBe(lecturesAvant + 1)
    await waitFor(() => expect(within(ligneDe('facture-fournisseur.pdf')).getByText(/Payée en espèces le 12\/03\/2026, 80,00\s€ \(par toi\)/)).toBeTruthy())
    const texte = document.body.textContent ?? ''
    expect(texte).not.toMatch(/123,45|67,89/)
    for (const appel of confirmer.mock.calls) expect(String(appel[0])).not.toMatch(/123,45|67,89/)
    expect(motsDuCabinet(texte)).toEqual([])
  })

  it('encaisse une vente : le montant part positif', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(await within(ligneDe('note-honoraires.pdf')).findByRole('button', { name: 'Je l’ai encaissée en espèces' }))
    fireEvent.change(screen.getByLabelText('Jour où tu as reçu les espèces'), { target: { value: '2026-03-12' } })
    fireEvent.change(screen.getByLabelText('Montant de tes espèces (€)'), { target: { value: '45,50' } })
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    expect(faux.ecritures).toEqual([{
      nom: 'regler_piece_par_la_caisse', args: { p_dossier_id: 'd1', p_piece_id: 'p2', p_date: '2026-03-12', p_montant: 45.5 },
    }])
  })

  it('un montant recopié avec ses milliers, « 1 234,56 », part à 1234.56 ; « 12 50 » se refuse avant le clic', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(await within(ligneDe('note-honoraires.pdf')).findByRole('button', { name: 'Je l’ai encaissée en espèces' }))
    fireEvent.change(screen.getByLabelText('Jour où tu as reçu les espèces'), { target: { value: '2026-03-12' } })
    fireEvent.change(screen.getByLabelText('Montant de tes espèces (€)'), { target: { value: '12 50' } })
    expect((bouton('Enregistrer') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Montant de tes espèces (€)'), { target: { value: '1 234,56' } })
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    expect(faux.ecritures.map((e) => e.args.p_montant)).toEqual([1234.56])
  })

  it('ne part pas sans la confirmation', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await ouvrirEtRemplir('Je l’ai payée en espèces', '2026-03-12', '80')
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    expect(faux.ecritures).toEqual([])
  })

  it('les refus avant le clic : la caisse qui passerait sous zéro, un montant signé, une date d’avant la caisse lue', async () => {
    await monter()
    await ouvrirEtRemplir('Je l’ai payée en espèces', '2026-03-12', '150')
    expect(screen.getByRole('alert').textContent).toMatch(/^Ce paiement de 150,00\u00a0€ rendrait la caisse négative le 12\/03\/2026 \(−50,00\u00a0€\)/)
    expect((bouton('Enregistrer') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Montant de tes espèces (€)'), { target: { value: '-10' } })
    expect(screen.getByRole('alert').textContent).toBe('Écris le montant sans signe : ta caisse sait déjà si ces espèces sortent ou entrent.')
    fireEvent.change(screen.getByLabelText('Montant de tes espèces (€)'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Jour où tu as payé'), { target: { value: '2024-12-31' } })
    expect(screen.getByRole('alert').textContent).toBe('Ta caisse est lue ici depuis le 01/01/2025 : pour un paiement plus ancien, demande à ton cabinet.')
    expect((bouton('Enregistrer') as HTMLButtonElement).disabled).toBe(true)
  })

  it('le refus de la base après le clic, sous ses mots', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.refusRpc = 'Ce paiement ne règle pas exactement cette pièce : à quelques centimes près, son écriture ne s\'équilibrerait pas. Vérifie le montant de tes espèces, ou demande à ton cabinet.'
    await ouvrirEtRemplir('Je l’ai payée en espèces', '2026-03-12', '80')
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    expect((await screen.findByRole('alert')).textContent).toBe(`Ton paiement n’a pas été enregistré : ${faux.refusRpc}`)
  })

  // Relecture adverse de l'espace du praticien (12/12/2026) : une connexion coupée disait « Ton paiement n’a pas été enregistré :
  // TypeError: Load failed » — de l'anglais, et peut-être faux (la base a pu écrire sans que la réponse revienne).
  it('une connexion coupée : ni l’anglais du navigateur, ni « n’a pas été enregistré » — le paiement est peut-être parti', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.refusRpc = 'TypeError: Load failed'
    await ouvrirEtRemplir('Je l’ai payée en espèces', '2026-03-12', '80')
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    expect((await screen.findByRole('alert')).textContent)
      .toBe(`${GESTE_PEUT_ETRE_ENREGISTRE.charAt(0).toUpperCase()}${GESTE_PEUT_ETRE_ENREGISTRE.slice(1)}.`)
  })

  // Relecture de « Mes pièces » (12/12/2026, A1) : la relecture de la caisse qui suit une connexion coupée rate aussi ; la caisse
  // devient muette, le formulaire du paiement se démontait avec son message — le praticien ne savait plus que son geste était
  // peut-être parti. Le message remonte à l'écran (le schéma de « Ma caisse »), et « Relire ma caisse » relit sans rien écrire.
  it('une connexion coupée puis une relecture ratée : le message reste dit à l’écran, et « Relire ma caisse » relit sans écrire', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.refusRpc = 'TypeError: Load failed'
    faux.coupeApresEcriture = true
    await ouvrirEtRemplir('Je l’ai payée en espèces', '2026-03-12', '80')
    await act(async () => { fireEvent.click(bouton('Enregistrer')) })
    await screen.findByText(/Ta caisse n’a pas pu être lue/)
    const attendu = `${GESTE_PEUT_ETRE_ENREGISTRE.charAt(0).toUpperCase()}${GESTE_PEUT_ETRE_ENREGISTRE.slice(1)}.`
    expect(screen.getByRole('alert').textContent).toBe(attendu)
    expect(screen.getByText(/Relis ta caisse ; si elle ne s’affiche toujours pas, recharge la page/)).toBeTruthy()
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
    const ecritures = faux.ecritures.length
    faux.lecturesCoupees = false
    faux.coupeApresEcriture = false
    faux.refusRpc = null
    faux.operations = [operation({})]
    faux.jours = { 2025: [jour({ report: 100, solde: 100 })], 2026: [jour({ jour: '2026-03-12', operations: -80, solde: 20 })] }
    await act(async () => { fireEvent.click(bouton('Relire ma caisse')) })
    await waitFor(() => expect(screen.queryByText(/Ta caisse n’a pas pu être lue/)).toBeNull())
    expect(faux.ecritures.length).toBe(ecritures)
    // Le message reste dit : la caisse relue montre le paiement, le praticien sait pourquoi il le relit.
    expect(screen.getByRole('alert').textContent).toBe(attendu)
    sansBouton('Relire ma caisse')
  })

  it('« par toi » sur ses saisies seules, « Retirer » sur elles seules, confirmé, sous le verrou', async () => {
    faux.pieces = [piece({}), piece({ id: 'p4', nom_fichier: 'autre-facture.pdf', created_at: '2026-03-01T09:00:00Z' })]
    faux.operations = [
      operation({}),
      operation({ id: 'o2', piece_id: 'p4', date: '2026-03-01', montant: -10, origine: 'cabinet', cree_par: 'u-cabinet', cree_le: '2026-03-01T10:00:00Z' }),
    ]
    faux.jours = {
      2025: [jour({ report: 100, solde: 100 })],
      2026: [jour({ jour: '2026-03-01', operations: -10, solde: 90 }), jour({ jour: '2026-03-12', operations: -80, solde: 10 })],
    }
    await monter()
    await within(ligneDe('facture-fournisseur.pdf')).findByText(/Payée en espèces le 12\/03\/2026, 80,00\s€ \(par toi\)/)
    expect(within(ligneDe('autre-facture.pdf')).getByText(/Payée en espèces le 01\/03\/2026, 10,00\s€ \(par ton cabinet\)/)).toBeTruthy()
    expect(within(ligneDe('autre-facture.pdf')).queryByText(/par toi/)).toBeNull()
    // Le paiement du cabinet : dit, sans « Retirer ».
    fireEvent.click(within(ligneDe('autre-facture.pdf')).getByRole('button', { name: 'Espèces de ta caisse' }))
    sansBouton('Retirer')
    // Le sien : « Retirer », confirmé, un seul appel pour deux clics.
    fireEvent.click(within(ligneDe('facture-fournisseur.pdf')).getByRole('button', { name: 'Espèces de ta caisse' }))
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.retenirRpc = true
    await act(async () => {
      fireEvent.click(bouton('Retirer'))
      fireEvent.click(bouton('Retirer'))
    })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(/^Retirer le paiement en espèces du 12\/03\/2026, 80,00\s€, de la pièce déposée le 05\/03\/2026 \? .*passera à 90,00\s€\./)
    expect(faux.ecritures).toEqual([{ nom: 'retirer_operation_caisse', args: { p_dossier_id: 'd1', p_operation_id: 'o1' } }])
    await act(async () => { for (const r of faux.rpcEnAttente.splice(0)) r() })
    await screen.findByText(/^Retiré : le paiement en espèces du 12\/03\/2026, 80,00\s€\.$/)
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
  })

  it('un paiement en vol retient le geste des autres pièces, même avant le rendu, jusqu’à la relecture', async () => {
    await monter()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await ouvrirEtRemplir('Je l’ai payée en espèces', '2026-03-12', '80')
    const geste = 'Je l’ai encaissée en espèces'
    faux.retenirRpc = true
    // Le clic sur la pièce B suit celui du paiement dans le MÊME `act` : le rendu qui la désactive n'a pas eu lieu.
    await act(async () => {
      fireEvent.click(bouton('Enregistrer'))
      fireEvent.click(within(ligneDe('note-honoraires.pdf')).getByRole('button', { name: geste }))
    })
    expect(screen.queryByLabelText('Jour où tu as reçu les espèces')).toBeNull()
    expect(screen.getByLabelText('Jour où tu as payé')).toBeTruthy()
    // Une fois rendu : B est désactivé, le clic n'ouvre rien, et un seul appel est parti.
    const boutonB = within(ligneDe('note-honoraires.pdf')).getByRole('button', { name: geste }) as HTMLButtonElement
    expect(boutonB.disabled).toBe(true)
    fireEvent.click(boutonB)
    expect(screen.queryByLabelText('Jour où tu as reçu les espèces')).toBeNull()
    expect((within(ligneDe('facture-fournisseur.pdf')).getByRole('button', { name: 'Je l’ai payée en espèces' }) as HTMLButtonElement).disabled).toBe(true)
    expect(faux.ecritures.map((e) => e.nom)).toEqual(['regler_piece_par_la_caisse'])
    // La base a écrit, la relecture est retenue : le verrou tient encore.
    faux.operations = [operation({})]
    faux.jours = { 2025: [jour({ report: 100, solde: 100 })], 2026: [jour({ jour: '2026-03-12', operations: -80, solde: 20 })] }
    faux.retenirCaisse = true
    await act(async () => { for (const r of faux.rpcEnAttente.splice(0)) r() })
    await screen.findByText(/^Enregistré : la pièce déposée le 05\/03\/2026/)
    expect((within(ligneDe('note-honoraires.pdf')).getByRole('button', { name: geste }) as HTMLButtonElement).disabled).toBe(true)
    // La relecture revenue, le bouton se réactive et ouvre son formulaire.
    faux.retenirCaisse = false
    await act(async () => { for (const r of faux.caisseEnAttente.splice(0)) r() })
    await act(async () => { for (const r of faux.caisseEnAttente.splice(0)) r() })
    await waitFor(() => expect((within(ligneDe('note-honoraires.pdf')).getByRole('button', { name: geste }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(within(ligneDe('note-honoraires.pdf')).getByRole('button', { name: geste }))
    expect(screen.getByLabelText('Jour où tu as reçu les espèces')).toBeTruthy()
    expect(faux.ecritures).toHaveLength(1)
  })

  it('le paiement d’avant la première année lue : « Retirer » grisé sous la phrase qui renvoie au cabinet, jamais « relis ta caisse »', async () => {
    faux.operations = [operation({ date: '2024-11-20', cree_le: '2024-11-20T10:00:00Z' })]
    await monter()
    fireEvent.click(await within(ligneDe('facture-fournisseur.pdf')).findByRole('button', { name: 'Espèces de ta caisse' }))
    expect((bouton('Retirer') as HTMLButtonElement).disabled).toBe(true)
    const phrase = 'Ta caisse est lue ici depuis le 01/01/2025 : pour un paiement plus ancien, demande à ton cabinet.'
    expect(screen.getAllByText(phrase).length).toBeGreaterThan(0)
    expect(document.body.textContent).not.toMatch(/relis ta caisse/)
  })
})

// COURSES2-Q1 (25/12/2026, lib/especesSurUnePieceRegleeParLeReleve.ts) : une facture d'achat que le relevé règle déjà ne se paie
// plus en espèces depuis « Mes pièces », pour l'accès « Achats » et « Dossier » qui lit `achats_regles_par_le_releve`.
describe('une facture d’achat que le relevé règle déjà', () => {
  const ACHAT = 'c0c0e740-0000-4000-8200-000000000001'
  // La phrase, quelle que soit sa typographie (l'espace avant les deux-points, l'apostrophe).
  const reglee = /^Ton cabinet a déjà enregistré le règlement de cette pièce\s:\sun paiement en espèces la réglerait deux fois\. Si tu l.as vraiment réglée en espèces, dis-le à ton cabinet\.$/
  beforeEach(() => {
    faux.avecAchats = true
    faux.pieces = [piece({ id: ACHAT }), piece({ id: 'p2', nom_fichier: 'note-honoraires.pdf', type_piece: 'vente', created_at: '2026-03-04T09:00:00Z' })]
  })

  it('sans « Achats » : rien ne se lit, le geste comme hier', async () => {
    faux.avecAchats = false
    faux.reglees = [ACHAT]
    await monter()
    await within(ligneDe('facture-fournisseur.pdf')).findByRole('button', { name: 'Je l’ai payée en espèces' })
    expect(faux.lectures).not.toContain('achats_regles_par_le_releve')
  })

  it('réglée : ni le geste ni le formulaire, la phrase sur sa ligne, sans un mot de la banque ; la vente garde le sien', async () => {
    faux.reglees = [ACHAT]
    await monter()
    await within(ligneDe('note-honoraires.pdf')).findByRole('button', { name: 'Je l’ai encaissée en espèces' })
    expect(within(ligneDe('facture-fournisseur.pdf')).queryByRole('button', { name: /espèces/i })).toBeNull()
    expect(within(ligneDe('facture-fournisseur.pdf')).getByText(reglee)).toBeTruthy()
    expect(within(ligneDe('facture-fournisseur.pdf')).getByText(reglee).closest('tr')?.textContent).not.toMatch(/relevé|rapproch|banque/i)
    expect(faux.lectures.filter((l) => l === 'achats_regles_par_le_releve')).toHaveLength(1)
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
  })

  it('pas réglée : le geste comme hier', async () => {
    faux.reglees = []
    await monter()
    await within(ligneDe('facture-fournisseur.pdf')).findByRole('button', { name: 'Je l’ai payée en espèces' })
    expect(screen.queryByText(reglee)).toBeNull()
  })

  it('la lecture pas encore revenue : aucun geste sur l’achat, aucune phrase d’échec ; puis le geste', async () => {
    faux.retenirReglements = true
    await monter()
    await within(ligneDe('note-honoraires.pdf')).findByRole('button', { name: 'Je l’ai encaissée en espèces' })
    expect(within(ligneDe('facture-fournisseur.pdf')).queryByRole('button', { name: /espèces/i })).toBeNull()
    expect(screen.queryByText(/n’a pas pu être lu/)).toBeNull()
    await act(async () => { for (const r of faux.reglementsEnAttente.splice(0)) r() })
    await within(ligneDe('facture-fournisseur.pdf')).findByRole('button', { name: 'Je l’ai payée en espèces' })
  })

  it('la lecture refusée : la phrase, aucun geste sur l’achat — le côté fermé ; la vente garde le sien', async () => {
    faux.reglementsRefuses = true
    await monter()
    await screen.findByText(/^Ce que ton cabinet a déjà réglé de tes factures d.achat n.a pas pu être lu/)
    expect(within(ligneDe('facture-fournisseur.pdf')).queryByRole('button', { name: /espèces/i })).toBeNull()
    expect(within(ligneDe('note-honoraires.pdf')).getByRole('button', { name: 'Je l’ai encaissée en espèces' })).toBeTruthy()
  })

  it('réglée avec un paiement saisi avant : la phrase, ni formulaire ni « Corriger », le retrait reste', async () => {
    faux.reglees = [ACHAT]
    faux.operations = [operation({ piece_id: ACHAT })]
    faux.jours = { 2025: [jour({ report: 100, solde: 100 })], 2026: [jour({ jour: '2026-03-12', operations: -80, solde: 20 })] }
    await monter()
    fireEvent.click(await within(ligneDe('facture-fournisseur.pdf')).findByRole('button', { name: 'Espèces de ta caisse' }))
    expect(screen.getByText(reglee)).toBeTruthy()
    expect(screen.queryByLabelText('Jour où tu as payé')).toBeNull()
    sansBouton('Corriger')
    expect(bouton('Retirer')).toBeTruthy()
  })
})
