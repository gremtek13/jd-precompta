import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import ClientAchats from './ClientAchats'
import { motsDuCabinet } from '../lib/espaceVentes'
import { REFUS_DES_ACHATS, type PaiementDeclare } from '../lib/achatsClient'
import { AVOIR_SANS_GESTE, PAYEE_SANS_GESTE, SANS_LA_CASE_ACHATS, type AchatDuClient } from '../lib/achatsClientVue'
import type { MesAchatsLus } from '../lib/achatsClientLecture'
import { ACHATS_REGLES_ILLISIBLES, REGLEE_PAR_LE_RELEVE } from '../lib/achatsReglesParLeReleve'
import type { AppelsDeLaReleve } from '../lib/receptionParLeClient'
import { RELEVE_COUPEE, SANS_TRACE_APRES_LA_COUPURE } from '../lib/gesteDuClientCoupe'

// « Mes achats » (étape B5), sous la case « Achats » : la lecture est mockée ; la base, par `rpc`. L'écran garde : rien avant
// le retour ; aucune facture sur une lecture partielle ; la case retirée en base ; le vide d'une liste entière seulement ; les
// nouvelles dites et marquées vues à l'ouverture, rien sur des vues lues en partie ; « J'ai payé » — le refus avant le clic,
// un envoi pour deux clics, tel qu'il part, puis la relecture ; l'échéance fixée à la version lue, jamais celle d'une facture
// électronique ; le retrait de sa déclaration sur confirmation ; les mots du client.

const faux = vi.hoisted(() => ({
  lecture: null as MesAchatsLus | null,
  lectures: 0,
  appels: [] as { nom: string; args: Record<string, unknown> }[],
  retenir: [] as (() => void)[],
  erreur: null as unknown,
  // « Relever ma plateforme » (B4r) : les appels que l'écran reçoit ; nuls, la relève n'est pas jouée.
  releve: null as AppelsDeLaReleve | null,
}))

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ dossierActifId: 'd1', session: { user: { id: 'u1' } } }) }))
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: Record<string, unknown>) => {
      faux.appels.push({ nom, args })
      return new Promise((r) => { faux.retenir.push(() => r({ data: faux.erreur ? null : {}, error: faux.erreur })) })
    },
  },
}))
vi.mock('../lib/receptionPlateforme', () => ({
  appelsDeLaReleveDuClient: () => {
    if (!faux.releve) throw new Error('relève non attendue dans ce test')
    return faux.releve
  },
}))
vi.mock('../lib/achatsClientLecture', () => ({
  lireMesAchats: () => { faux.lectures++; return faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {}) },
}))

beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-11T10:00:00Z')) })
afterAll(() => { vi.useRealTimers() })
afterEach(() => { faux.lecture = null; faux.lectures = 0; faux.appels = []; faux.retenir = []; faux.erreur = null; faux.releve = null; vi.restoreAllMocks() })

const piece = (p: Partial<AchatDuClient>): AchatDuClient => ({
  id: 'p1', dossier_id: 'd1', type_piece: 'achat', source: 'upload', nom_fichier: 'facture-octobre.pdf', tiers: 'Fournisseur fictif',
  date_piece: '2026-10-01', montant_ttc: 120.5, statut: 'validee', identite_numero: null, date_echeance: null,
  echeance_fixee_par: null, echeance_fixee_le: null, created_at: '2026-10-02T08:00:00Z', ...p,
})
const paiement = (p: Partial<PaiementDeclare>): PaiementDeclare => ({
  id: 'x1', dossier_id: 'd1', piece_id: 'p1', date_paiement: '2026-11-02', moyen: 'virement', montant: 120.5, declare_par: 'u1',
  declare_le: '2026-11-03T09:00:00Z', retire_par: null, retire_le: null, ...p,
})
const lue = <T,>(lignes: T[], complete = true) => ({ lignes, complete, motif: complete ? null : 'lecture interrompue' })
const lecture = (pieces: AchatDuClient[], paiements: PaiementDeclare[] = [], vues: string[] = [], p: Partial<Extract<MesAchatsLus, { etat: 'lus' }>> = {}): MesAchatsLus => ({
  dossierId: 'd1', etat: 'lus', pieces: lue(pieces), paiements: lue(paiements), regleesParLeReleve: { etat: 'non_demandes' },
  vues: lue(vues.map((id) => ({ id: `v-${id}`, dossier_id: 'd1', piece_id: id, utilisateur: 'u1', vue_le: '2026-11-01T00:00:00Z' }))),
  ...p,
})
const carte = (nom: string) => screen.findByRole('listitem', { name: `Facture « ${nom} »` })

describe('« Mes achats »', () => {
  it('rien avant le retour ; une lecture partielle ne montre aucune facture ; sans la case en base ; une liste entière vide le dit', async () => {
    const premier = render(<ClientAchats />)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    premier.unmount()
    faux.lecture = lecture([piece({})], [], [], { paiements: lue([], false) })
    const second = render(<ClientAchats />)
    expect(await screen.findByText(/Tes factures d’achat n'ont pas pu être/)).toBeTruthy()
    expect(screen.queryByText('Fournisseur fictif')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    second.unmount()
    faux.lecture = { dossierId: 'd1', etat: 'sans_achats' }
    const troisieme = render(<ClientAchats />)
    expect(await screen.findByText(SANS_LA_CASE_ACHATS)).toBeTruthy()
    troisieme.unmount()
    faux.lecture = lecture([])
    render(<ClientAchats />)
    expect(await screen.findByText('Ton cabinet n’a reçu aucune facture d’achat de ton activité pour l’instant.')).toBeTruthy()
    expect(faux.appels).toEqual([])
  })

  it('les factures pas encore vues se disent nouvelles et se marquent vues à l’ouverture ; des vues lues en partie, rien', async () => {
    faux.lecture = lecture([piece({}), piece({ id: 'p2', nom_fichier: 'ancienne.pdf', tiers: 'Autre fictif', date_piece: '2026-01-01' })], [], ['p2'])
    const premier = render(<ClientAchats />)
    const nouvelle = await carte('facture-octobre.pdf')
    expect(within(nouvelle).getByText('Nouvelle')).toBeTruthy()
    expect(within(await carte('ancienne.pdf')).queryByText('Nouvelle')).toBeNull()
    await waitFor(() => expect(faux.appels).toEqual([{ nom: 'marquer_vues', args: { p_dossier_id: 'd1', p_pieces: ['p1'] } }]))
    premier.unmount()
    faux.appels = []
    faux.lecture = lecture([piece({})], [], [], { vues: lue([], false) })
    render(<ClientAchats />)
    expect(within(await carte('facture-octobre.pdf')).queryByText('Nouvelle')).toBeNull()
    expect(screen.getByText(/Tes visites n'ont pas pu être/)).toBeTruthy()
    expect(faux.appels).toEqual([])
  })

  it('une connexion coupée pendant le marquage des vues le dit en français, jamais le message du navigateur', async () => {
    faux.lecture = lecture([piece({})], [], [])
    faux.erreur = { message: 'TypeError: Load failed', details: '', hint: '', code: '' }
    render(<ClientAchats />)
    await carte('facture-octobre.pdf')
    await waitFor(() => expect(faux.appels.map((a) => a.nom)).toEqual(['marquer_vues']))
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByText('Tes factures n’ont pas pu se marquer vues : la connexion à internet s’est coupée. Elles se diront encore nouvelles à ta prochaine visite.')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Load failed/)
  })

  it('« J’ai payé » : le refus avant le clic ; un envoi pour deux clics, tel qu’il part ; puis la relecture', async () => {
    faux.lecture = lecture([piece({ date_echeance: '2026-11-01', echeance_fixee_par: 'u1', echeance_fixee_le: '2026-10-05T10:00:00Z' })], [], ['p1'])
    render(<ClientAchats />)
    const c = await carte('facture-octobre.pdf')
    expect(within(c).getByText('En retard')).toBeTruthy()
    expect(within(c).getByText(/fixée par toi le 05\/10\/2026/)).toBeTruthy()
    fireEvent.click(within(c).getByRole('button', { name: 'J’ai payé' }))
    const declarer = within(c).getByRole('button', { name: 'Déclarer ce paiement' }) as HTMLButtonElement
    expect(within(c).getByText(REFUS_DES_ACHATS.moyenPaiement)).toBeTruthy()
    expect(declarer.disabled).toBe(true)
    fireEvent.change(within(c).getByLabelText('Moyen'), { target: { value: 'cheque' } })
    fireEvent.change(within(c).getByLabelText('Montant payé (€)'), { target: { value: '10,005' } })
    expect(within(c).getByText(REFUS_DES_ACHATS.montantPaiement)).toBeTruthy()
    // La règle commune des nombres saisis : des espaces hors des milliers se refusent, les milliers recopiés se lisent.
    fireEvent.change(within(c).getByLabelText('Montant payé (€)'), { target: { value: '12 0' } })
    expect(within(c).getByText(REFUS_DES_ACHATS.montantPaiement)).toBeTruthy()
    fireEvent.change(within(c).getByLabelText('Montant payé (€)'), { target: { value: '1 234,56' } })
    expect(within(c).queryByText(REFUS_DES_ACHATS.montantPaiement)).toBeNull()
    fireEvent.change(within(c).getByLabelText('Montant payé (€)'), { target: { value: '100,25' } })
    fireEvent.change(within(c).getByLabelText('Payée le'), { target: { value: '2026-11-12' } })
    expect(within(c).getByText(REFUS_DES_ACHATS.datePaiement)).toBeTruthy()
    fireEvent.change(within(c).getByLabelText('Payée le'), { target: { value: '2026-11-10' } })
    expect(declarer.disabled).toBe(false)
    act(() => { fireEvent.click(declarer); fireEvent.click(declarer) })
    expect(faux.appels).toEqual([{ nom: 'declarer_paiement_piece', args: {
      p_piece_id: 'p1', p_date: '2026-11-10', p_moyen: 'cheque', p_montant: 100.25,
    } }])
    const avant = faux.lectures
    faux.lecture = lecture([piece({})], [paiement({ montant: 100.25, moyen: 'cheque', date_paiement: '2026-11-10' })], ['p1'])
    await act(async () => { faux.retenir.forEach((r) => r()) })
    await waitFor(() => expect(faux.lectures).toBe(avant + 1))
    expect(await screen.findByText('Ton paiement est déclaré à ton cabinet.')).toBeTruthy()
    expect(screen.getByText(/Déclarée payée par toi : le 10\/11\/2026, par chèque/)).toBeTruthy()
    expect(motsDuCabinet(globalThis.document.body.textContent ?? '')).toEqual([])
  })

  // « J'AI PAYÉ » DONT LA RÉPONSE SE PERD (lot 5, 12/12/2026) : la base ne dédoublonne pas une déclaration, et le formulaire resté
  // ouvert laissait un second clic la déclarer deux fois. La liste relue tranche.
  async function declarerCoupe() {
    faux.lecture = lecture([piece({})], [], ['p1'])
    render(<ClientAchats />)
    const c = await carte('facture-octobre.pdf')
    fireEvent.click(within(c).getByRole('button', { name: 'J’ai payé' }))
    fireEvent.change(within(c).getByLabelText('Moyen'), { target: { value: 'cheque' } })
    faux.erreur = { message: 'TypeError: Load failed', details: '', hint: '', code: '' }
    fireEvent.click(within(c).getByRole('button', { name: 'Déclarer ce paiement' }))
    return c
  }

  it('une connexion coupée pendant « J’ai payé » que la liste relue ne retrouve pas : ni « pas déclaré », ni anglais ; le formulaire reste, et le dit', async () => {
    const c = await declarerCoupe()
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByText(SANS_TRACE_APRES_LA_COUPURE.paiement)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Load failed|n’est pas déclaré/)
    expect((within(c).getByRole('button', { name: 'Déclarer ce paiement' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('une connexion coupée pendant « J’ai payé » que la liste relue retrouve : c’est fait, le formulaire se ferme, aucun second envoi', async () => {
    const c = await declarerCoupe()
    faux.lecture = lecture([piece({})], [paiement({ moyen: 'cheque', date_paiement: '2026-11-11', montant: 120.5 })], ['p1'])
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByText('Ton paiement est déclaré à ton cabinet.')).toBeTruthy()
    expect(within(c).queryByRole('button', { name: 'Déclarer ce paiement' })).toBeNull()
    expect(faux.appels.filter((a) => a.nom === 'declarer_paiement_piece')).toHaveLength(1)
  })

  it('une connexion coupée pendant « J’ai payé », la liste relue en partie : rien ne tranche, la phrase de la coupure et aucun geste', async () => {
    await declarerCoupe()
    faux.lecture = lecture([piece({})], [], ['p1'], { paiements: lue([], false) })
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByText(/Tes factures d’achat n'ont pas pu être/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Déclarer ce paiement' })).toBeNull()
    expect(document.body.textContent).not.toMatch(/Load failed/)
  })

  it('« Relever ma plateforme » coupée par le réseau le dit en français, et que la relève se refait', async () => {
    faux.lecture = lecture([piece({})], [], ['p1'])
    faux.releve = { lister: () => Promise.reject(new TypeError('Load failed')), recevoir: () => Promise.reject(new TypeError('Load failed')) } as unknown as AppelsDeLaReleve
    render(<ClientAchats />)
    await carte('facture-octobre.pdf')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Relever ma plateforme' })) })
    expect(await screen.findByText(`Ta plateforme n’a pas pu être relevée : ${RELEVE_COUPEE}`)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Load failed/)
  })

  it('l’échéance se fixe à la version lue ; celle d’une facture électronique ne s’offre pas ; le refus de la base se dit', async () => {
    faux.lecture = lecture([piece({}), piece({ id: 'p2', nom_fichier: 'recue.xml', source: 'plateforme', date_echeance: '2026-12-31' })], [], ['p1', 'p2'])
    render(<ClientAchats />)
    const recue = await carte('recue.xml')
    expect(within(recue).getByText(/lue sur la facture électronique/)).toBeTruthy()
    expect(within(recue).queryByRole('button', { name: /échéance/ })).toBeNull()
    const c = await carte('facture-octobre.pdf')
    fireEvent.click(within(c).getByRole('button', { name: 'Fixer l’échéance' }))
    fireEvent.change(within(c).getByLabelText('Échéance'), { target: { value: '1999-12-31' } })
    expect(within(c).getByText(REFUS_DES_ACHATS.echeanceHorsBornes)).toBeTruthy()
    fireEvent.change(within(c).getByLabelText('Échéance'), { target: { value: '2026-12-15' } })
    const bouton = within(c).getByRole('button', { name: 'Enregistrer l’échéance' })
    faux.erreur = { message: REFUS_DES_ACHATS.echeanceChangee, code: '22023' }
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(faux.appels).toEqual([{ nom: 'fixer_echeance_piece', args: { p_piece_id: 'p1', p_echeance: '2026-12-15', p_echeance_lue: null } }])
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByText(`L’échéance n’est pas enregistrée : ${REFUS_DES_ACHATS.echeanceChangee}`)).toBeTruthy()
  })

  // sql-13#1 : la base refuse l'échéance d'une facture qu'une écriture validée cite ; le client ne lit pas les écritures, et le
  // refus lui parvient à ses mots, sans « écriture » ni « exercice ».
  it('le refus d’une facture d’une année close se dit aux mots du client', async () => {
    faux.lecture = lecture([piece({})], [], ['p1'])
    render(<ClientAchats />)
    const c = await carte('facture-octobre.pdf')
    fireEvent.click(within(c).getByRole('button', { name: 'Fixer l’échéance' }))
    fireEvent.change(within(c).getByLabelText('Échéance'), { target: { value: '2026-12-15' } })
    faux.erreur = { message: 'Cette pièce porte une écriture validée de l\'exercice 2025 : son échéance ne change plus.', code: '23514' }
    act(() => { fireEvent.click(within(c).getByRole('button', { name: 'Enregistrer l’échéance' })) })
    await act(async () => { faux.retenir.forEach((r) => r()) })
    const alerte = await screen.findByText(/L’échéance n’est pas enregistrée/)
    expect(alerte.textContent).toBe('L’échéance n’est pas enregistrée : Ton cabinet a clos l’année 2025 : l’échéance de cette facture ne change plus.')
    expect(alerte.textContent).not.toMatch(/écriture|exercice/)
  })

  it('retirer sa déclaration, sur une confirmation qui la nomme ; celle d’un autre accès ne se retire pas d’ici', async () => {
    faux.lecture = lecture([piece({})], [paiement({}), paiement({ id: 'x2', declare_par: 'u2', declare_le: '2026-11-04T09:00:00Z' })], ['p1'])
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<ClientAchats />)
    const c = await carte('facture-octobre.pdf')
    const boutons = within(c).getAllByRole('button', { name: 'Retirer' })
    expect(boutons).toHaveLength(1)
    act(() => { fireEvent.click(boutons[0]); fireEvent.click(boutons[0]) })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toContain('« facture-octobre.pdf »')
    expect(faux.appels).toEqual([{ nom: 'retirer_paiement_declare', args: { p_paiement_id: 'x1' } }])
  })

  it('ses déclarations couvrent le TTC : plus de « J’ai payé », la phrase le dit, l’échéance et « Retirer » restent (ACHREG-Q1 (B))', async () => {
    faux.lecture = lecture([
      piece({}),
      piece({ id: 'p2', nom_fichier: 'en-partie.pdf' }),
    ], [paiement({ montant: 100 }), paiement({ id: 'x2', montant: 20.5 }), paiement({ id: 'x3', piece_id: 'p2', montant: 120.49 })], ['p1', 'p2'])
    render(<ClientAchats />)
    const couverte = await carte('facture-octobre.pdf')
    expect(within(couverte).queryByRole('button', { name: 'J’ai payé' })).toBeNull()
    expect(within(couverte).getByText(PAYEE_SANS_GESTE)).toBeTruthy()
    expect(within(couverte).getByRole('button', { name: 'Fixer l’échéance' })).toBeTruthy()
    expect(within(couverte).getAllByRole('button', { name: 'Retirer' })).toHaveLength(2)
    const enPartie = await carte('en-partie.pdf')
    expect(within(enPartie).getByRole('button', { name: 'J’ai payé' })).toBeTruthy()
    expect(within(enPartie).queryByText(PAYEE_SANS_GESTE)).toBeNull()
  })

  it('le relevé règle la facture : plus de « J’ai payé », la phrase le dit ; illisible, une ligne et les gestes d’hier (ACHREG-Q2 (B), 303)', async () => {
    // La lecture rendue telle que lib/achatsClientLecture.ts la rend drapeau levé (achatsClientLecture.test.ts joue les deux
    // états) : les identifiants que la fonction a dits, ou « illisibles » avec un motif que l'écran ne recopie pas.
    faux.lecture = lecture([piece({}), piece({ id: 'p2', nom_fichier: 'non-reglee.pdf' })], [], ['p1', 'p2'],
      { regleesParLeReleve: { etat: 'lus', ids: new Set(['p1']) } })
    const premier = render(<ClientAchats />)
    const reglee = await carte('facture-octobre.pdf')
    expect(within(reglee).getByText(REGLEE_PAR_LE_RELEVE)).toBeTruthy()
    expect(within(reglee).queryByRole('button', { name: 'J’ai payé' })).toBeNull()
    expect(within(reglee).getByRole('button', { name: 'Fixer l’échéance' })).toBeTruthy()
    const autre = await carte('non-reglee.pdf')
    expect(within(autre).getByRole('button', { name: 'J’ai payé' })).toBeTruthy()
    expect(within(autre).queryByText(REGLEE_PAR_LE_RELEVE)).toBeNull()
    expect(screen.queryByText(ACHATS_REGLES_ILLISIBLES)).toBeNull()
    expect(motsDuCabinet(globalThis.document.body.textContent ?? '')).toEqual([])
    premier.unmount()
    faux.lecture = lecture([piece({})], [], ['p1'], { regleesParLeReleve: { etat: 'illisibles', motif: 'Accès refusé à ce dossier.' } })
    render(<ClientAchats />)
    const c = await carte('facture-octobre.pdf')
    expect(screen.getByText(ACHATS_REGLES_ILLISIBLES).getAttribute('role')).toBe('status')
    expect(within(c).getByRole('button', { name: 'J’ai payé' })).toBeTruthy()
    expect(within(c).queryByText(REGLEE_PAR_LE_RELEVE)).toBeNull()
    expect(globalThis.document.body.textContent).not.toContain('Accès refusé')
    expect(motsDuCabinet(globalThis.document.body.textContent ?? '')).toEqual([])
  })

  it('un avoir (montant négatif) n’offre ni « J’ai payé » ni l’échéance, la phrase le dit ; sa déclaration d’avant se retire encore', async () => {
    faux.lecture = lecture([
      piece({}),
      piece({ id: 'p2', nom_fichier: 'avoir.pdf', montant_ttc: -24 }),
      piece({ id: 'p3', nom_fichier: 'non-lue.pdf', montant_ttc: null }),
    ], [paiement({ piece_id: 'p2', montant: 24 })], ['p1', 'p2', 'p3'])
    render(<ClientAchats />)
    const avoir = await carte('avoir.pdf')
    expect(within(avoir).getByText(AVOIR_SANS_GESTE)).toBeTruthy()
    expect(within(avoir).queryByRole('button', { name: 'J’ai payé' })).toBeNull()
    expect(within(avoir).queryByRole('button', { name: /échéance/ })).toBeNull()
    expect(within(avoir).getByRole('button', { name: 'Retirer' })).toBeTruthy()
    // Une facture, et une pièce dont le montant n'est pas lu, gardent leurs gestes.
    for (const nom of ['facture-octobre.pdf', 'non-lue.pdf']) {
      const c = await carte(nom)
      expect(within(c).getByRole('button', { name: 'J’ai payé' })).toBeTruthy()
      expect(within(c).getByRole('button', { name: 'Fixer l’échéance' })).toBeTruthy()
      expect(within(c).queryByText(AVOIR_SANS_GESTE)).toBeNull()
    }
    expect(motsDuCabinet(globalThis.document.body.textContent ?? '')).toEqual([])
  })

  it('B4RS-Q2 : une facture que la relève n’a pas reçue se dit sous sa date de réception, jamais sous son nom', async () => {
    const sansErreur = { definitif: false, raison: null, perimee: false, acces_refuse: false, identifiants_refuses: false }
    faux.releve = {
      lister: async () => ({ erreur: null, drapeaux: sansErreur, donnees: {
        hote: 'pa.exemple.fr', version: 'v1', depuis: null, complete: true, motif: null, jusqua: null,
        ecartes: { illisible: 0, format: 0, statut_inconnu: 0, doublons: 0 },
        flux: [{ id: 'f1', sens: 'achat', syntaxe: 'CII', direction: 'In', nom: 'Client-Voisin-Facture.xml',
          recu_le: '2026-11-03T09:00:00.000Z', mis_a_jour: '2026-11-03T09:00:00.000Z', etat: 'pret', deja_recue: false }],
      } }),
      recevoir: async () => ({ erreur: 'La plateforme ne répond pas.', drapeaux: sansErreur, donnees: null }),
    }
    faux.lecture = lecture([])
    render(<ClientAchats />)
    fireEvent.click(await screen.findByRole('button', { name: 'Relever ma plateforme' }))
    const liste = await screen.findByRole('list', { name: 'Factures non reçues cette fois' })
    expect(within(liste).getByText('Facture reçue le 03/11/2026 : La plateforme ne répond pas.')).toBeTruthy()
    expect(globalThis.document.body.textContent).not.toContain('Client-Voisin')
    expect(motsDuCabinet(globalThis.document.body.textContent ?? '')).toEqual([])
  })
})
