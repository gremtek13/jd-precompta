import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientBanque from './ClientBanque'
import { motsDuCabinet } from '../lib/espaceVentes'
import type { EncaissementDuClient, FactureDuClient, MouvementDuClient, PieceDuClient } from '../lib/banqueClient'
import type { ControleReleveBancaire, JustificatifPropose, PrecisionMouvement, ReglementGroupe } from '../lib/types'
import { typo } from '../lib/typographie'
import { champDeFichierAuClavier } from '../test/champDeFichier'

// « MA BANQUE » (espace client, étape P9) : l'écran du client qui porte la case « Banque ». Ce que ces cas gardent :
//  1. « Chargement… » d'abord, rien d'offert ; la case « Banque » relue à la BASE : absente ou illisible, rien n'est montré ;
//  2. le relevé lu en entier : les mouvements de la période, l'état de chacun, le résumé, le solde LU, les mois couverts,
//     la recherche commune et ses « N sur M » ;
//  3. chaque lecture partielle, table par table, et ce qu'elle tait ;
//  4. les refus dits avant le clic (pièce déjà envoyée, précision vide ou trop longue) ;
//  5. les trois gestes par les trois fonctions seules — et le dépôt suivi de la proposition —, sous UN verrou relâché après
//     la relecture : deux puis trois clics dans le même `act`, aucun autre geste pendant l'écriture ;
//  6. le garde des mots du client (`motsDuCabinet`) sur tout ce qui s'affiche.
// Le faux client APPLIQUE les filtres (src/test/filtresPostgrest.ts). Données FICTIVES.

const MOI = 'u-client'

const faux = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  // Une table dont la lecture s'arrête après N lignes, son compte annoncé entier : une lecture partielle.
  muetApres: {} as Record<string, number>,
  droits: { cabinet: false, membre: true, ventes: false, banque: true } as unknown,
  refusDroits: null as string | null,
  retenirLectures: false,
  // Les lectures de la case relue (`droits_sur_le_dossier`) : une par vague de lecture de l'écran.
  droitsLus: 0,
  lecturesEnAttente: [] as (() => void)[],
  retenirRpc: false,
  rpcEnAttente: [] as (() => void)[],
  refusRpc: null as string | null,
  // Posé, l'écriture qui suit coupe aussi la relecture (le réseau absent, relecture adverse du 12/12/2026).
  coupeApresEcriture: false,
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
  lectures: [] as string[],
  ecritures: [] as string[],
  dossierActifId: 'd1' as string | null,
  depot: null as unknown,
  depots: [] as string[],
  // Le VRAI dépôt à la place de la doublure : les bornes du seau des pièces (ligne 22.6) se jugent avant tout envoi.
  depotReel: false,
}))

// L'état d'avant les comptes bancaires, que ces cas éprouvent : `COMPTES_BANCAIRES_PREVUS` est LEVÉ depuis le 27/11/2026
// (MCB5g en production, 258 et 259) ; ici forcé baissé — un drapeau levé garde son état d'avant éprouvé. L'écran sous le
// drapeau levé (un seul compte : celui d'hier ; plusieurs : chacun le sien) se joue dans les tests de MCB2 à MCB7.
vi.mock('../lib/comptesBancaires', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/comptesBancaires')>()), COMPTES_BANCAIRES_PREVUS: false,
}))
// REL-BQ1 : le drapeau `COUVERTURE_RELUE_PREVUE` joué par un accesseur — baissé par défaut, comme le vrai : l'écran d'hier,
// que ces cas gardent ; levé par le bloc qui le joue (« Mon année », plus bas).
const couverture = vi.hoisted(() => ({ relue: false }))
vi.mock('../lib/couvertureRelue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/couvertureRelue')>()),
  get COUVERTURE_RELUE_PREVUE() { return couverture.relue },
}))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: faux.dossierActifId, session: { user: { id: 'u-client' }, access_token: 'jeton-fictif' } }),
}))

vi.mock('../lib/depot', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../lib/depot')>()
  return {
    deposerFichier: async (dossierId: string, fichier: File, lot: Set<string>) => {
      faux.depots.push(fichier.name)
      return faux.depotReel ? reel.deposerFichier(dossierId, fichier, lot) : faux.depot
    },
  }
})

vi.mock('../lib/supabase', async () => {
  const { filtrer, predicatEq } = await import('../test/filtresPostgrest')
  const attendreLecture = () => (faux.retenirLectures ? new Promise<void>((r) => { faux.lecturesEnAttente.push(r) }) : Promise.resolve())
  return {
    supabase: {
      rpc: (nom: string, args: Record<string, unknown>) => {
        if (nom === 'droits_sur_le_dossier') {
          faux.droitsLus += 1
          return attendreLecture().then(() => (faux.refusDroits
            ? { data: null, error: { message: faux.refusDroits } }
            : { data: faux.droits, error: null }))
        }
        faux.rpcs.push({ nom, args })
        if (faux.coupeApresEcriture) faux.refusDroits = 'TypeError: Load failed'
        const repondre = () => (faux.refusRpc ? { data: null, error: { message: faux.refusRpc, code: '22023' } } : { data: { id: 'neuf' }, error: null })
        if (faux.retenirRpc) return new Promise((r) => { faux.rpcEnAttente.push(() => r(repondre())) })
        return Promise.resolve(repondre())
      },
      from: (table: string) => {
        if (!(table in faux.tables)) throw new Error(`Table non attendue : ${table}`)
        const predicats: ((l: Record<string, unknown>) => boolean)[] = []
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        let colonnes: string[] | null = null
        const c: Record<string, unknown> = {}
        const ecrire = (op: string) => () => { faux.ecritures.push(`${table} ${op}`); return c }
        Object.assign(c, {
          select: (liste?: string) => { colonnes = !liste || liste === '*' ? null : liste.split(',').map((x) => x.trim()); return c },
          eq: (col: string, v: unknown) => { predicats.push(predicatEq(col, v)); return c },
          order: () => c,
          range: (d: number, f: number) => { debut = d; fin = f; return c },
          insert: ecrire('insert'), update: ecrire('update'), delete: ecrire('delete'), upsert: ecrire('upsert'),
          then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => attendreLecture().then(() => {
            faux.lectures.push(table)
            const toutes = filtrer(faux.tables[table], predicats)
            const rendu = toutes.slice(debut, Math.min(fin + 1, toutes.length, faux.muetApres[table] ?? Infinity))
              .map((l) => (colonnes ? Object.fromEntries(colonnes.map((k) => [k, l[k]])) : l))
            return { data: rendu, error: null, count: toutes.length }
          }).then(suite, echec),
        })
        return c
      },
    },
  }
})

// ── Le jeu d'essai ─────────────────────────────────────────────────────────────────────────────────────────────────
const mouvement = (o: Partial<MouvementDuClient>): MouvementDuClient => ({
  id: 'l0', dossier_id: 'd1', date: '2026-09-15', libelle: 'PRLV FICTIF', montant: -10, statut: 'non_rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: null, emprunt_id: null, ventilee: false, reglement_groupe: false, compte_bilan: null,
  declaration_tva_id: null, prelevement_personnel: false, encaissements_de_factures: false, created_at: '2026-09-20T08:00:00Z', ...o,
})
// Étape VF5g : une facture source et un encaissement de son registre, tels que l'écran les lit.
const facture = (o: Partial<FactureDuClient>): FactureDuClient => ({
  id: 'f0', dossier_id: 'd1', numero: 'F2026-0000', type: 'facture', statut: 'validee', facture_origine_id: null, source_de_la_vente: true, ...o,
})
const encaissement = (o: Partial<EncaissementDuClient>): EncaissementDuClient => ({
  id: 'e0', dossier_id: 'd1', facture_id: 'f0', montant: 100, ligne_bancaire_id: null, annule_id: null, retire_le: null,
  cree_le: '2026-09-21T08:00:00Z', ...o,
})
const piece = (o: Partial<PieceDuClient>): PieceDuClient => ({ id: 'p0', dossier_id: 'd1', nom_fichier: 'piece.pdf', created_at: '2026-09-01T08:00:00Z', ...o })
const proposition = (o: Partial<JustificatifPropose>): JustificatifPropose => ({
  id: 'j0', dossier_id: 'd1', ligne_bancaire_id: 'l2', piece_id: 'p1', auteur_id: MOI, origine: 'client',
  created_at: '2026-09-11T08:00:00Z', retire_le: null, retire_par: null, ...o,
})
const precision = (o: Partial<PrecisionMouvement>): PrecisionMouvement => ({
  id: 'q0', dossier_id: 'd1', ligne_bancaire_id: 'l6', auteur_id: 'u-cabinet', origine: 'cabinet', texte: 'Quel est ce prélèvement ?',
  created_at: '2026-07-10T08:00:00Z', ...o,
})
const part = (o: Partial<ReglementGroupe>): ReglementGroupe => ({
  id: 'r0', dossier_id: 'd1', ligne_bancaire_id: 'l8', piece_id: 'p1', montant: 100, created_at: '2026-09-21T08:00:00Z', ...o,
})
const controle = (o: Partial<ControleReleveBancaire>): ControleReleveBancaire => ({
  id: 'c0', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', source_fichier: null, solde_initial: 0, solde_final: 5432.1, somme_mouvements: 5432.1, ecart: 0,
  coherent: true, periode_debut: '2026-08-01', periode_fin: '2026-08-31', created_at: '2026-09-02T08:00:00Z', ...o,
})
const nues = (lignes: readonly object[]): Record<string, unknown>[] => lignes.map((l) => ({ ...l }))

function poser() {
  faux.tables = {
    lignes_bancaires: nues([
      mouvement({ id: 'l1', date: '2026-09-15', libelle: 'PRLV FICTIF TELECOM', montant: -39.99 }),
      mouvement({ id: 'l2', date: '2026-09-10', libelle: 'CB FICTIVE PAPETERIE', montant: -27.35 }),
      mouvement({ id: 'l3', date: '2026-08-20', libelle: 'VIR FICTIF ASSURANCE MALADIE', montant: 1850.4, statut: 'rapprochee', categorie_id: 'c9' }),
      mouvement({ id: 'l4', date: '2026-08-06', libelle: 'PRLV FICTIF ENERGIE', montant: -84.2, statut: 'rapprochee', piece_id: 'p3' }),
      mouvement({ id: 'l5', date: '2026-07-25', libelle: 'VIR FICTIF COMPTE PERSO', montant: -1200, statut: 'ignoree', prelevement_personnel: true }),
      mouvement({ id: 'l6', date: '2026-07-02', libelle: 'FRAIS FICTIFS', montant: -8.5 }),
      mouvement({ id: 'l7', date: '2025-12-30', libelle: 'PRLV FICTIF ANCIEN', montant: -10, statut: 'ignoree' }),
      mouvement({ id: 'l8', date: '2026-09-20', libelle: 'VIR FICTIF GROUPE', montant: -372, statut: 'rapprochee', reglement_groupe: true }),
      mouvement({ id: 'lx', dossier_id: 'd2', date: '2026-09-30', libelle: 'AUTRE SOCIETE FICTIVE', montant: -1 }),
    ]),
    justificatifs_proposes: nues([
      proposition({ id: 'j1' }),
      proposition({ id: 'j2', piece_id: 'p2', auteur_id: 'u-cabinet', origine: 'cabinet', created_at: '2026-09-12T08:00:00Z' }),
      proposition({ id: 'j0', ligne_bancaire_id: 'l1', piece_id: 'p2', retire_le: '2026-09-16T08:00:00Z', retire_par: MOI }),
    ]),
    precisions_mouvements: nues([precision({ id: 'q1' })]),
    reglements_groupes: nues([part({ id: 'r1' }), part({ id: 'r2', piece_id: 'p2' })]),
    pieces: nues([
      piece({ id: 'p1', nom_fichier: 'facture-papeterie.pdf' }),
      piece({ id: 'p2', nom_fichier: 'facture-materiel.pdf' }),
      piece({ id: 'p3', nom_fichier: 'facture-energie.pdf' }),
      piece({ id: 'p9', dossier_id: 'd2', nom_fichier: 'autre-societe.pdf' }),
    ]),
    controles_releves_bancaires: nues([
      controle({ id: 'c1' }),
      controle({ id: 'c2', periode_fin: '2026-09-30', solde_final: 9999, coherent: false }),
    ]),
    // Les ventes (étape VF5g) : aucune facture tant qu'un cas n'en pose. Un client « Banque » seul ne les lit jamais.
    factures_emises: [],
    encaissements_factures: [],
  }
}

// Le dossier qui a basculé (étape VF5g) : F2026-0021, encaissée par un virement que le cabinet a CLASSÉ par ses
// encaissements ; F2026-0022, encaissée par un virement RÉSERVÉ, pas encore classé ; une facture d'une autre société.
function poserLesVentes() {
  faux.tables.lignes_bancaires.push(...nues([
    mouvement({ id: 'lv1', date: '2026-09-28', libelle: 'VIR FICTIF HORIZON F2026-0022', montant: 480 }),
    mouvement({ id: 'lv2', date: '2026-09-21', libelle: 'VIR FICTIF DURAND F2026-0021', montant: 598.5, statut: 'rapprochee', encaissements_de_factures: true }),
  ]))
  faux.tables.factures_emises = nues([
    facture({ id: 'f1', numero: 'F2026-0021' }),
    facture({ id: 'f2', numero: 'F2026-0022' }),
    facture({ id: 'fx', dossier_id: 'd2', numero: 'F2026-0099' }),
  ])
  faux.tables.encaissements_factures = nues([
    encaissement({ id: 'e1', facture_id: 'f1', ligne_bancaire_id: 'lv2', montant: 600 }),
    encaissement({ id: 'e2', facture_id: 'f2', ligne_bancaire_id: 'lv1', montant: 480, cree_le: '2026-09-28T18:00:00Z' }),
  ])
}

beforeEach(() => {
  poser()
  Object.assign(faux, {
    muetApres: {}, droits: { cabinet: false, membre: true, ventes: false, banque: true }, refusDroits: null,
    retenirLectures: false, droitsLus: 0, lecturesEnAttente: [], retenirRpc: false, rpcEnAttente: [], refusRpc: null, coupeApresEcriture: false, rpcs: [],
    lectures: [], ecritures: [], dossierActifId: 'd1', depot: null, depots: [],
  })
})
afterEach(() => { expect(faux.ecritures, 'aucune écriture directe d’une table').toEqual([]) })

async function monter() {
  render(<MemoryRouter><ClientBanque /></MemoryRouter>)
  await screen.findByRole('heading', { name: 'Ma banque' })
  await act(async () => {})
}
const texte = () => (document.body.textContent ?? '').replace(/[  ]/g, ' ')
const ligne = (libelle: string) => screen.getByText(libelle).closest('tr') as HTMLElement
async function ouvrir(libelle: string) {
  await act(async () => { fireEvent.click(within(ligne(libelle)).getByRole('button', { name: 'Ouvrir' })) })
}
const boutons = (nom: string) => screen.queryAllByRole('button', { name: nom })
const libelles = () => [...document.querySelectorAll('tbody tr td[data-libelle="Libellé"]')].map((t) => t.textContent)

describe('avant la lecture, et la case « Banque » vue par la base', () => {
  it('« Chargement… », rien d’autre, tant que rien n’est revenu', async () => {
    faux.retenirLectures = true
    render(<MemoryRouter><ClientBanque /></MemoryRouter>)
    await act(async () => {})
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(document.querySelectorAll('table, button, select, textarea, input')).toHaveLength(0)
    expect(texte()).not.toMatch(/aucun|solde/i)
    await act(async () => { faux.lecturesEnAttente.splice(0).forEach((r) => r()) })
    await act(async () => {})
    expect(await screen.findByText('PRLV FICTIF TELECOM')).toBeTruthy()
  })

  it('sans la case, selon la base : rien n’est montré, et l’écran dit pourquoi', async () => {
    faux.droits = { cabinet: false, membre: true, ventes: true, banque: false }
    await monter()
    expect(screen.getByText(/Ton cabinet n’a pas ouvert « Ma banque » dans ton espace/)).toBeTruthy()
    expect(document.querySelectorAll('table, button, select')).toHaveLength(0)
    expect(texte()).not.toContain('PRLV FICTIF')
    expect(motsDuCabinet(texte())).toEqual([])
  })

  // PRAT2 (02/12/2026) : le motif de la base n'entre pas dans la phrase du praticien — l'infobulle le porte (PRAT-Q1).
  it('des droits illisibles ferment l’écran ; la phrase sans le motif, le motif en infobulle', async () => {
    faux.refusDroits = 'refus fictif'
    await monter()
    const phrase = screen.getByText(/^Ta banque ne s’affiche pas : ton accès à ta banque n’a pas pu être vérifié\. Sans elle/)
    expect(phrase.getAttribute('title')).toContain('refus fictif')
    expect(document.body.textContent).not.toContain('refus fictif')
    // Aucun geste : le seul bouton relit la banque, sans rien écrire (relecture adverse du 12/12/2026).
    expect(document.querySelectorAll('table')).toHaveLength(0)
    expect([...document.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Relire ma banque'])
  })

  // MA-BANQUE#1 (relecture adverse du 26/12/2026) : « Relire ma banque » partait sans verrou — deux clics, deux relectures, et la
  // plus lente écrivait en dernier. Un verrou en `useRef` : deux clics dans le même act ne relisent qu'une fois ; le bouton se
  // grise pendant la relecture, et revient après.
  it('« Relire ma banque » : deux clics dans le même act, une seule relecture', async () => {
    faux.refusDroits = 'refus fictif'
    await monter()
    const relire = screen.getByRole('button', { name: 'Relire ma banque' })
    faux.refusDroits = null
    faux.retenirLectures = true
    try {
      const avant = faux.droitsLus
      await act(async () => { fireEvent.click(relire); fireEvent.click(relire) })
      expect(faux.droitsLus - avant).toBe(1)
      expect((screen.getByRole('button', { name: 'Relire ma banque' }) as HTMLButtonElement).disabled).toBe(true)
      await act(async () => { faux.lecturesEnAttente.splice(0).forEach((r) => r()) })
      await act(async () => {})
      expect(await screen.findByText('PRLV FICTIF TELECOM')).toBeTruthy()
    } finally {
      faux.retenirLectures = false
    }
  })

  it('sans société affichée : rien n’est demandé', async () => {
    faux.dossierActifId = null
    render(<MemoryRouter><ClientBanque /></MemoryRouter>)
    await act(async () => {})
    expect(screen.getByText(/Aucune activité ne t’est encore rattachée/)).toBeTruthy()
    expect(faux.lectures).toEqual([])
  })
})

describe('le relevé lu en entier', () => {
  it('les mouvements de l’année la plus récente, l’état de chacun, le solde LU et les mois couverts', async () => {
    await monter()
    // Les lectures du dossier affiché, et elles seules.
    expect(new Set(faux.lectures)).toEqual(new Set(['lignes_bancaires', 'justificatifs_proposes', 'precisions_mouvements',
      'reglements_groupes', 'pieces', 'controles_releves_bancaires']))
    expect(libelles()).toEqual(['PRLV FICTIF TELECOM', 'CB FICTIVE PAPETERIE', 'VIR FICTIF ASSURANCE MALADIE',
      'PRLV FICTIF ENERGIE', 'VIR FICTIF COMPTE PERSO', 'FRAIS FICTIFS', 'VIR FICTIF GROUPE'])
    const etat = (libelle: string) => within(ligne(libelle)).getByText((_, e) => e?.matches('td[data-libelle="État"]') ?? false).textContent
    expect(etat('PRLV FICTIF TELECOM')).toBe('Sans justificatif')
    expect(etat('CB FICTIVE PAPETERIE')).toBe('Justificatif envoyé')
    expect(etat('VIR FICTIF ASSURANCE MALADIE')).toBe('Justifié par le relevé')
    expect(etat('PRLV FICTIF ENERGIE')).toBe('Justifié par une pièce')
    expect(etat('VIR FICTIF COMPTE PERSO')).toBe('Justifié par le relevé')
    expect(etat('FRAIS FICTIFS')).toBe('Demandé par ton cabinet')
    expect(texte()).toContain('Sur 2026, 2 mouvements sans justificatif, dont 1 demandé par ton cabinet. 1 justificatif envoyé en attente de ton cabinet.')
    // Le solde du dernier relevé COHÉRENT, jamais celui d'un relevé incohérent plus récent, jamais une somme.
    expect(texte()).toContain('Solde au relevé du 31/08/2026 : 5 432,10 €')
    expect(texte()).not.toContain('9 999')
    expect(texte()).toContain('Ton relevé va de décembre 2025 à septembre 2026, dernier mouvement le 20/09/2026.')
    expect(texte()).toContain('Mois sans aucun mouvement dans ton relevé : janvier 2026, février 2026')
    // Le montant d'un mouvement, en euros, sans jamais la catégorie.
    expect(within(ligne('PRLV FICTIF TELECOM')).getByText((_, e) => e?.matches('td[data-libelle="Montant"]') ?? false).textContent?.replace(/[  ]/g, ' ')).toBe('-39,99 €')
    expect(texte()).not.toMatch(/catégorie|c9|compte 6/i)
    expect(motsDuCabinet(texte())).toEqual([])
  })

  it('la période, l’état et la recherche : « N sur M » après les filtres, avant la recherche', async () => {
    await monter()
    fireEvent.change(screen.getByLabelText('Période'), { target: { value: 'toutes' } })
    expect(libelles()).toContain('PRLV FICTIF ANCIEN')
    expect(texte()).toContain('Sur tout ton relevé, 2 mouvements')
    fireEvent.change(screen.getByLabelText('Période'), { target: { value: '2025' } })
    expect(libelles()).toEqual(['PRLV FICTIF ANCIEN'])
    expect(texte()).toContain('Sur 2025, aucun mouvement n’attend de pièce de ta part.')
    fireEvent.change(screen.getByLabelText('Période'), { target: { value: '2026' } })
    fireEvent.change(screen.getByLabelText('Afficher'), { target: { value: 'attend' } })
    expect(libelles()).toEqual(['PRLV FICTIF TELECOM', 'FRAIS FICTIFS'])
    fireEvent.change(screen.getByLabelText('Rechercher un mouvement…'), { target: { value: 'telecom' } })
    expect(libelles()).toEqual(['PRLV FICTIF TELECOM'])
    expect(screen.getByText('1 sur 2')).toBeTruthy()
    // La recherche ne change pas le résumé : il compte la période.
    expect(texte()).toContain('Sur 2026, 2 mouvements sans justificatif')
    fireEvent.change(screen.getByLabelText('Rechercher un mouvement…'), { target: { value: 'introuvable' } })
    expect(texte()).toContain('Aucun mouvement ne correspond à « introuvable ».')
  })

  it('le détail d’un mouvement : ses pièces, ses envois, son fil — et pas de bouton pour retirer l’envoi d’un autre', async () => {
    await monter()
    await ouvrir('VIR FICTIF GROUPE')
    expect(texte()).toContain('Pièces : facture-papeterie.pdf, facture-materiel.pdf.')
    await ouvrir('CB FICTIVE PAPETERIE')
    expect(texte()).toContain('facture-papeterie.pdf — Toi, le 11/09/2026')
    expect(texte()).toContain('facture-materiel.pdf — Ton cabinet, le 12/09/2026')
    expect(boutons('Retirer')).toHaveLength(1)
    await ouvrir('FRAIS FICTIFS')
    expect(texte()).toContain('Ton cabinet, le 10/07/2026 : Quel est ce prélèvement ?')
    expect(motsDuCabinet(texte())).toEqual([])
    // Le garde des mots n'est pas aveugle sur ce texte : une phrase du cabinet plantée y serait vue.
    expect(motsDuCabinet(`${texte()} Vérifiez la pièce.`).length).toBeGreaterThan(0)
  })

  it('un mouvement classé ou écarté n’offre pas d’envoyer une pièce ; il garde son fil', async () => {
    await monter()
    await ouvrir('PRLV FICTIF ENERGIE')
    expect(screen.queryByText('Envoyer une pièce pour ce mouvement')).toBeNull()
    expect(screen.getByLabelText('Ta précision')).toBeTruthy()
  })
})

describe('les lectures partielles, table par table', () => {
  it('les mouvements : ni tableau, ni résumé, ni couverture — le bandeau le dit', async () => {
    faux.muetApres = { lignes_bancaires: 2 }
    await monter()
    expect(document.querySelector('table')).toBeNull()
    expect(texte()).toContain("Tes mouvements n'ont pas pu être affichés en entier.")
    expect(texte()).not.toMatch(/Ton relevé va de|Sur 2026/)
    // Le solde, lu au relevé contrôlé, ne dépend pas des mouvements.
    expect(texte()).toContain('Solde au relevé du 31/08/2026')
  })

  it.each(['justificatifs_proposes', 'precisions_mouvements'])('%s : ni état, ni geste, ni résumé', async (table) => {
    faux.muetApres = { [table]: 0 }
    await monter()
    expect(texte()).toContain("Tes justificatifs envoyés et tes précisions n'ont pas pu être affichés en entier.")
    expect(texte()).not.toMatch(/Sans justificatif|Justificatif envoyé|Sur 2026/)
    expect((screen.getByLabelText('Afficher') as HTMLSelectElement).disabled).toBe(true)
    await ouvrir('PRLV FICTIF TELECOM')
    expect(texte()).toContain('L’état de ce mouvement ne s’affiche pas tant que tes envois n’ont pas été lus en entier.')
    expect(screen.queryByLabelText('Ta précision')).toBeNull()
    expect(screen.queryByText('Envoyer une pièce pour ce mouvement')).toBeNull()
  })

  it('les pièces : pas de choix d’une pièce déjà déposée, le dépôt reste offert', async () => {
    faux.muetApres = { pieces: 1 }
    await monter()
    expect(texte()).toContain("Tes pièces n'ont pas pu être affichées en entier.")
    await ouvrir('PRLV FICTIF TELECOM')
    expect(screen.queryByLabelText('Une pièce déjà déposée')).toBeNull()
    expect(texte()).toContain('Choisir une pièce déjà déposée ne t’est pas proposé')
    expect(screen.getByText('Déposer une nouvelle pièce')).toBeTruthy()
  })

  it('les parts des virements groupés : leurs pièces se taisent, l’état reste', async () => {
    faux.muetApres = { reglements_groupes: 1 }
    await monter()
    await ouvrir('VIR FICTIF GROUPE')
    expect(texte()).toContain('Justifié par une pièce. Ton cabinet a rapproché ce mouvement de sa pièce : il n’attend rien de toi. Les pièces de ce virement ne s’affichent pas.')
    expect(texte()).not.toContain('facture-papeterie.pdf, ')
  })

  it('les relevés contrôlés : le solde se tait', async () => {
    faux.muetApres = { controles_releves_bancaires: 1 }
    await monter()
    expect(texte()).toContain('Le solde ne s’affiche pas : tes relevés contrôlés n’ont pas pu être lus en entier.')
    expect(texte()).not.toContain('5 432,10')
  })
})

describe('les encaissements de tes factures (étape VF5g)', () => {
  const etat = (libelle: string) => within(ligne(libelle)).getByText((_, e) => e?.matches('td[data-libelle="État"]') ?? false).textContent
  const VENTES_ET_BANQUE = { cabinet: false, membre: true, ventes: true, banque: true }

  it('« Banque » et « Ventes » : le registre lu après la case, le réservé et le classé dits, aucune pièce à envoyer sur le réservé', async () => {
    poserLesVentes()
    faux.droits = VENTES_ET_BANQUE
    await monter()
    expect(new Set(faux.lectures)).toEqual(new Set(['lignes_bancaires', 'justificatifs_proposes', 'precisions_mouvements',
      'reglements_groupes', 'pieces', 'controles_releves_bancaires', 'factures_emises', 'encaissements_factures']))
    expect(etat('VIR FICTIF HORIZON F2026-0022')).toBe('Encaissement enregistré — ton cabinet le classe')
    expect(etat('VIR FICTIF DURAND F2026-0021')).toBe('Encaissement de tes factures')
    // Les autres mouvements ne changent pas, ni le compte de ce qui attend une pièce.
    expect(etat('PRLV FICTIF TELECOM')).toBe('Sans justificatif')
    expect(texte()).toContain('Sur 2026, 2 mouvements sans justificatif, dont 1 demandé par ton cabinet. 1 justificatif '
      + 'envoyé en attente de ton cabinet. 1 encaissement de tes factures attend que ton cabinet le classe.')
    await ouvrir('VIR FICTIF HORIZON F2026-0022')
    expect(texte()).toContain('Encaissement enregistré — ton cabinet le classe. L’encaissement d’une de tes factures est '
      + 'enregistré sur ce mouvement : ton cabinet le classera par cet encaissement. Il n’attend pas de pièce de toi — une pièce '
      + 'envoyée ici ne pourrait pas lui être rattachée. Facture : F2026-0022.')
    expect(screen.queryByText('Envoyer une pièce pour ce mouvement')).toBeNull()
    expect(screen.queryByLabelText('Une pièce déjà déposée')).toBeNull()
    expect(document.querySelector('input[type="file"]')).toBeNull()
    // La précision reste offerte : la base l'écrit sur tout mouvement du dossier.
    expect(screen.getByLabelText('Ta précision')).toBeTruthy()
    await ouvrir('VIR FICTIF DURAND F2026-0021')
    expect(texte()).toContain('Encaissement de tes factures. Ton cabinet a classé ce mouvement par les encaissements de tes '
      + 'factures : il n’attend rien de toi. Facture : F2026-0021.')
    expect(texte()).not.toContain('F2026-0099')
    expect(motsDuCabinet(texte())).toEqual([])
  })

  it('les filtres : le réservé attend son cabinet avec les justificatifs envoyés ; le classé est justifié', async () => {
    poserLesVentes()
    faux.droits = VENTES_ET_BANQUE
    await monter()
    fireEvent.change(screen.getByLabelText('Afficher'), { target: { value: 'propose' } })
    expect(libelles()).toEqual(['CB FICTIVE PAPETERIE', 'VIR FICTIF HORIZON F2026-0022'])
    fireEvent.change(screen.getByLabelText('Afficher'), { target: { value: 'justifie' } })
    expect(libelles()).toContain('VIR FICTIF DURAND F2026-0021')
    fireEvent.change(screen.getByLabelText('Afficher'), { target: { value: 'attend' } })
    expect(libelles()).not.toContain('VIR FICTIF HORIZON F2026-0022')
  })

  it('« Banque » seul : rien de plus — le registre n’est pas lu, le classé est « Traité par ton cabinet » (VF5-Q3)', async () => {
    poserLesVentes()
    await monter()
    expect(faux.lectures).not.toContain('factures_emises')
    expect(faux.lectures).not.toContain('encaissements_factures')
    expect(etat('VIR FICTIF HORIZON F2026-0022')).toBe('Sans justificatif')
    expect(etat('VIR FICTIF DURAND F2026-0021')).toBe('Traité par ton cabinet')
    expect(texte()).not.toMatch(/Encaissement|F2026-0022\./)
    await ouvrir('VIR FICTIF HORIZON F2026-0022')
    expect(screen.getByText('Envoyer une pièce pour ce mouvement')).toBeTruthy()
  })

  it.each([
    ['factures_emises', 'tes factures n’ont pas été lues en entier'],
    ['encaissements_factures', 'les encaissements de tes factures n’ont pas été lus en entier'],
  ])('%s lu en partie : l’état neuf se tait, rien ne s’offre sur un mouvement libre, le bandeau le dit', async (table, motif) => {
    poserLesVentes()
    faux.droits = VENTES_ET_BANQUE
    faux.muetApres = { [table]: 1 }
    await monter()
    expect(texte()).toContain('Tes factures et leurs encaissements n\'ont pas pu être affichés en entier. L’état des mouvements '
      + 'que ton cabinet n’a pas encore classés ne s’affiche pas, et rien ne t’y est proposé')
    // Le motif, en infobulle comme les autres bandeaux du client : la lecture qui a manqué.
    expect(screen.getByText(/^Tes factures et leurs encaissements/).getAttribute('title')).toBe(motif)
    // Les mouvements libres — le réservé, et ceux qu'il pourrait être — se taisent ; le classé dit ce que dit le relevé seul.
    expect(etat('VIR FICTIF HORIZON F2026-0022')).toBe('—')
    expect(etat('PRLV FICTIF TELECOM')).toBe('—')
    expect(etat('VIR FICTIF DURAND F2026-0021')).toBe('Traité par ton cabinet')
    expect(etat('PRLV FICTIF ENERGIE')).toBe('Justifié par une pièce')
    expect(texte()).not.toMatch(/Encaissement (de tes|enregistré)|Sur 2026/)
    expect((screen.getByLabelText('Afficher') as HTMLSelectElement).disabled).toBe(true)
    await ouvrir('VIR FICTIF HORIZON F2026-0022')
    expect(texte()).toContain('L’état de ce mouvement ne s’affiche pas tant que les encaissements de tes factures n’ont pas été lus en entier.')
    expect(screen.queryByText('Envoyer une pièce pour ce mouvement')).toBeNull()
    expect(screen.queryByLabelText('Ta précision')).toBeNull()
    // Un mouvement que le registre ne change pas garde ses gestes.
    await ouvrir('PRLV FICTIF ENERGIE')
    expect(screen.getByLabelText('Ta précision')).toBeTruthy()
    expect(motsDuCabinet(texte())).toEqual([])
  })

  it('une lecture du registre qui lève : l’écran reste, l’état neuf se tait, le bandeau le dit', async () => {
    poserLesVentes()
    faux.droits = VENTES_ET_BANQUE
    delete faux.tables.encaissements_factures
    await monter()
    expect(screen.getByText(/^Tes factures et leurs encaissements/).getAttribute('title')).toContain('encaissements_factures')
    expect(etat('VIR FICTIF HORIZON F2026-0022')).toBe('—')
    expect(etat('VIR FICTIF DURAND F2026-0021')).toBe('Traité par ton cabinet')
  })

  it('un filtre d’état choisi ne cache pas, sur un registre devenu partiel, les mouvements qui se taisent', async () => {
    poserLesVentes()
    faux.droits = VENTES_ET_BANQUE
    await monter()
    fireEvent.change(screen.getByLabelText('Afficher'), { target: { value: 'justifie' } })
    expect(libelles()).not.toContain('PRLV FICTIF TELECOM')
    // La précision écrite relit tout : le registre revient lu en partie.
    await ouvrir('VIR FICTIF DURAND F2026-0021')
    fireEvent.change(screen.getByLabelText('Ta précision'), { target: { value: 'Le virement de la facture de septembre.' } })
    faux.muetApres = { encaissements_factures: 0 }
    faux.lectures = []
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Envoyer la précision' })) })
    expect(faux.rpcs.map((r) => r.nom)).toEqual(['ecrire_precision_mouvement'])
    expect(faux.lectures).toContain('encaissements_factures')
    expect(libelles()).toContain('PRLV FICTIF TELECOM')
    expect(etat('PRLV FICTIF TELECOM')).toBe('—')
  })
})

describe('la facture d’avant d’un virement mixte (étape VF8h ; VF5H-Q3)', () => {
  const etat = (libelle: string) => within(ligne(libelle)).getByText((_, e) => e?.matches('td[data-libelle="État"]') ?? false).textContent
  const VENTES_ET_BANQUE = { cabinet: false, membre: true, ventes: true, banque: true }
  const MIXTE = 'VIR FICTIF BUREAU MIXTE'

  // Sur le dossier basculé de VF5g, un virement de 900 € que le cabinet a CLASSÉ par ses encaissements : F2026-0023, source
  // de sa vente, et F2025-0187, facture d'avant la bascule, dont l'encaissement a été enregistré le premier.
  function poserLeVirementMixte() {
    poserLesVentes()
    faux.tables.lignes_bancaires.push(...nues([
      mouvement({ id: 'lv3', date: '2026-09-26', libelle: MIXTE, montant: 900, statut: 'rapprochee', encaissements_de_factures: true }),
    ]))
    faux.tables.factures_emises.push(...nues([
      facture({ id: 'f3', numero: 'F2026-0023' }),
      facture({ id: 'fa', numero: 'F2025-0187', source_de_la_vente: false }),
    ]))
    faux.tables.encaissements_factures.push(...nues([
      encaissement({ id: 'e3', facture_id: 'f3', ligne_bancaire_id: 'lv3', montant: 500, cree_le: '2026-09-26T10:00:00Z' }),
      encaissement({ id: 'ea', facture_id: 'fa', ligne_bancaire_id: 'lv3', montant: 400, cree_le: '2026-09-25T10:00:00Z' }),
    ]))
  }

  it('« Banque » et « Ventes » : le détail nomme la facture d’avant avec la facture source, dans l’ordre de la garde', async () => {
    poserLeVirementMixte()
    faux.droits = VENTES_ET_BANQUE
    await monter()
    expect(etat(MIXTE)).toBe('Encaissement de tes factures')
    // La ligne du tableau ne nomme aucune facture : seul le détail le fait.
    expect(texte()).not.toContain('F2025-0187')
    await ouvrir(MIXTE)
    expect(texte()).toContain('Encaissement de tes factures. Ton cabinet a classé ce mouvement par les encaissements de tes '
      + 'factures : il n’attend rien de toi. Factures : F2025-0187, F2026-0023.')
    // Le virement d'une facture source seule garde sa ligne d'hier.
    await ouvrir('VIR FICTIF DURAND F2026-0021')
    expect(texte()).toContain('Facture : F2026-0021.')
    expect(motsDuCabinet(texte())).toEqual([])
  })

  it('« Banque » seul : rien de plus — « Traité par ton cabinet », aucune facture nommée (VF5-Q3)', async () => {
    poserLeVirementMixte()
    await monter()
    expect(faux.lectures).not.toContain('factures_emises')
    expect(etat(MIXTE)).toBe('Traité par ton cabinet')
    await ouvrir(MIXTE)
    expect(texte()).toContain('Traité par ton cabinet.')
    expect(texte()).not.toMatch(/F2025-0187|F2026-0023|Facture\(s\)/)
  })

  it.each(['factures_emises', 'encaissements_factures'])('%s lu en partie : le virement mixte dit ce que dit le relevé seul, '
    + 'sans facture', async (table) => {
    poserLeVirementMixte()
    faux.droits = VENTES_ET_BANQUE
    faux.muetApres = { [table]: 1 }
    await monter()
    expect(screen.getByText(/^Tes factures et leurs encaissements/)).toBeTruthy()
    expect(etat(MIXTE)).toBe('Traité par ton cabinet')
    await ouvrir(MIXTE)
    expect(texte()).not.toMatch(/F2025-0187|F2026-0023|Facture\(s\)/)
  })
})

describe('les refus, dits avant le clic', () => {
  it('une pièce déjà envoyée pour ce mouvement ne se choisit pas ; une pièce d’une autre société n’est pas offerte', async () => {
    await monter()
    await ouvrir('CB FICTIVE PAPETERIE')
    const choix = screen.getByLabelText('Une pièce déjà déposée') as HTMLSelectElement
    const options = [...choix.options].map((o) => [o.value, o.disabled, o.textContent])
    expect(options.map((o) => o[0])).toEqual(['', 'p1', 'p2', 'p3'])
    expect(options.find((o) => o[0] === 'p1')?.[1]).toBe(true)
    expect(options.find((o) => o[0] === 'p1')?.[2]).toContain('(déjà envoyée pour ce mouvement)')
    expect(options.find((o) => o[0] === 'p3')?.[1]).toBe(false)
    const envoyer = screen.getByRole('button', { name: 'Envoyer cette pièce' }) as HTMLButtonElement
    expect(envoyer.disabled).toBe(true)
    fireEvent.change(choix, { target: { value: 'p1' } })
    expect(screen.getByText('Cette pièce est déjà proposée pour ce mouvement.')).toBeTruthy()
    expect(envoyer.disabled).toBe(true)
    fireEvent.click(envoyer)
    expect(faux.rpcs).toEqual([])
  })

  it('une précision vide ou faite de blancs ne part pas ; trop longue, elle le dit', async () => {
    await monter()
    await ouvrir('FRAIS FICTIFS')
    const envoyer = screen.getByRole('button', { name: 'Envoyer la précision' }) as HTMLButtonElement
    expect(envoyer.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Ta précision'), { target: { value: ' \n\t ' } })
    expect(envoyer.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Ta précision'), { target: { value: 'a'.repeat(2001) } })
    expect(screen.getByText('Une précision tient en 2 000 caractères au plus.')).toBeTruthy()
    expect(envoyer.disabled).toBe(true)
    // Une émoticône compte pour un caractère, comme en base.
    fireEvent.change(screen.getByLabelText('Ta précision'), { target: { value: '😀'.repeat(1500) } })
    expect(envoyer.disabled).toBe(false)
    expect(texte()).toContain('1500 / 2 000 caractères')
  })
})

describe('les gestes, par les trois fonctions et sous un verrou', () => {
  it('envoyer une pièce déjà déposée : proposer_justificatif, puis la relecture', async () => {
    await monter()
    await ouvrir('PRLV FICTIF TELECOM')
    fireEvent.change(screen.getByLabelText('Une pièce déjà déposée'), { target: { value: 'p3' } })
    faux.lectures = []
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Envoyer cette pièce' })) })
    expect(faux.rpcs).toEqual([{ nom: 'proposer_justificatif', args: { p_dossier_id: 'd1', p_ligne_bancaire_id: 'l1', p_piece_id: 'p3' } }])
    expect(faux.lectures).toContain('justificatifs_proposes')
    expect(screen.getByRole('status').textContent).toBe(typo('Ta pièce est envoyée : ton cabinet la voit à côté de ce mouvement.'))
  })

  // Relecture adverse de « Ma banque » (12/12/2026). Au téléphone, la connexion coupée pendant l'envoi disait « Ta pièce n’a pas
  // été envoyée : TypeError: Load failed » — de l'anglais, et peut-être faux (la base a pu écrire). Puis la relecture, ratée elle
  // aussi, remplaçait le relevé par « Ta banque ne s’affiche pas… Recharge la page » : le message disparaissait avec la fiche.
  it('une connexion coupée : la pièce peut-être envoyée, le message gardé quand la relecture rate, et « Relire ma banque » sans écrire', async () => {
    await monter()
    await ouvrir('PRLV FICTIF TELECOM')
    fireEvent.change(screen.getByLabelText('Une pièce déjà déposée'), { target: { value: 'p3' } })
    faux.refusRpc = 'TypeError: Load failed'
    faux.coupeApresEcriture = true
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Envoyer cette pièce' })) })
    const echec = await screen.findByText(/Ta banque ne s’affiche pas/)
    expect(echec.textContent).toMatch(/Relis ta banque ; si elle ne s’affiche toujours pas, recharge la page\.$/)
    const attendu = 'La connexion à internet s’est coupée avant la réponse : ta pièce est peut-être envoyée. '
      + 'Regarde ce mouvement une fois le réseau revenu, avant de recommencer.'
    expect(screen.getByRole('alert').textContent).toBe(typo(attendu))
    expect(document.body.textContent).not.toMatch(/Load failed|n’a pas été envoyée/)
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
    faux.coupeApresEcriture = false
    faux.refusDroits = null
    faux.refusRpc = null
    const ecritures = faux.rpcs.length
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Relire ma banque' })) })
    await screen.findByText('PRLV FICTIF TELECOM')
    expect(faux.rpcs.length).toBe(ecritures)
    expect(screen.queryByText(/Ta banque ne s’affiche pas/)).toBeNull()
  })

  it('deux, puis trois clics dans le même act : une seule proposition, et rien d’autre n’est offert pendant l’écriture', async () => {
    await monter()
    await ouvrir('PRLV FICTIF TELECOM')
    fireEvent.change(screen.getByLabelText('Une pièce déjà déposée'), { target: { value: 'p3' } })
    faux.retenirRpc = true
    const envoyer = screen.getByRole('button', { name: 'Envoyer cette pièce' })
    await act(async () => { fireEvent.click(envoyer); fireEvent.click(envoyer) })
    expect(faux.rpcs).toHaveLength(1)
    await act(async () => { fireEvent.click(envoyer); fireEvent.click(envoyer); fireEvent.click(envoyer) })
    expect(faux.rpcs).toHaveLength(1)
    // Pendant l'écriture, aucun geste : ni une précision, ni un dépôt.
    fireEvent.change(screen.getByLabelText('Ta précision'), { target: { value: 'Un abonnement.' } })
    expect((screen.getByRole('button', { name: 'Envoyer la précision' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByLabelText('Ta précision') as HTMLTextAreaElement).disabled).toBe(true)
    // Relâché après la relecture : le geste revient.
    faux.retenirRpc = false
    await act(async () => { faux.rpcEnAttente.splice(0).forEach((r) => r()) })
    await act(async () => {})
    expect((screen.getByLabelText('Ta précision') as HTMLTextAreaElement).disabled).toBe(false)
  })

  it('le verrou tient jusqu’à la FIN de la relecture', async () => {
    await monter()
    await ouvrir('FRAIS FICTIFS')
    fireEvent.change(screen.getByLabelText('Ta précision'), { target: { value: 'Des frais de tenue de compte.' } })
    faux.retenirLectures = true
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Envoyer la précision' })) })
    expect(faux.rpcs.map((r) => r.nom)).toEqual(['ecrire_precision_mouvement'])
    // La relecture est partie, et n'est pas revenue : le geste reste fermé, la saisie aussi.
    expect(faux.lecturesEnAttente.length).toBeGreaterThan(0)
    expect((screen.getByLabelText('Ta précision') as HTMLTextAreaElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Envoyer la précision' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Envoyer la précision' })) })
    expect(faux.rpcs).toHaveLength(1)
    faux.retenirLectures = false
    await act(async () => { faux.lecturesEnAttente.splice(0).forEach((r) => r()) })
    await act(async () => {})
    expect((screen.getByLabelText('Ta précision') as HTMLTextAreaElement).value).toBe('')
  })

  it('une précision part TELLE QUELLE, et la zone ne se vide que si elle est écrite', async () => {
    await monter()
    await ouvrir('FRAIS FICTIFS')
    const saisie = '  Frais de tenue\nde compte.  '
    fireEvent.change(screen.getByLabelText('Ta précision'), { target: { value: saisie } })
    faux.refusRpc = 'Accès refusé à ce dossier.'
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Envoyer la précision' })) })
    expect(faux.rpcs).toEqual([{ nom: 'ecrire_precision_mouvement', args: { p_dossier_id: 'd1', p_ligne_bancaire_id: 'l6', p_texte: saisie } }])
    expect(screen.getByRole('status').textContent).toBe(typo('Ta précision n’a pas été envoyée : Accès refusé à ce dossier.'))
    expect((screen.getByLabelText('Ta précision') as HTMLTextAreaElement).value).toBe(saisie)
    faux.refusRpc = null
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Envoyer la précision' })) })
    expect((screen.getByLabelText('Ta précision') as HTMLTextAreaElement).value).toBe('')
    expect(screen.getByRole('status').textContent).toBe('Ta précision est envoyée à ton cabinet.')
  })

  it('retirer sa proposition : retirer_proposition ; un refus de la base se dit', async () => {
    await monter()
    await ouvrir('CB FICTIVE PAPETERIE')
    faux.refusRpc = 'Cette proposition est déjà retirée, depuis le 12/09/2026.'
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retirer' })) })
    expect(faux.rpcs).toEqual([{ nom: 'retirer_proposition', args: { p_dossier_id: 'd1', p_proposition_id: 'j1' } }])
    expect(screen.getByRole('status').textContent).toBe(typo('Ta proposition n’a pas été retirée : Cette proposition est déjà retirée, depuis le 12/09/2026.'))
  })

  // LE DÉPÔT DEPUIS UN MOUVEMENT AU CLAVIER (25/12/2026) : le champ, caché par `display: none`, ne s'atteignait pas par Tab. Il reste
  // dans le parcours, nommé par son bouton, et se désactive (le bouton aussi, à la vue) pendant l'envoi et sa relecture.
  it('le champ du dépôt s’atteint au clavier, nommé par son bouton, et se désactive pendant l’envoi', async () => {
    await monter()
    await ouvrir('PRLV FICTIF TELECOM')
    const champ = champDeFichierAuClavier('Déposer une nouvelle pièce')
    expect(champ.accept).toBe('.pdf,.jpg,.jpeg,.png')
    expect(champ.closest('label')?.classList.contains('btn')).toBe(true)
    faux.depot = { statut: 'ok', cible: { type: 'piece', id: 'p-neuve' } }
    faux.retenirRpc = true
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF-1.4 fictif'], 'recu.pdf', { type: 'application/pdf' })] } }) })
    const pendant = screen.getByLabelText('Déposer une nouvelle pièce', { selector: 'input[type="file"]' }) as HTMLInputElement
    expect(pendant.disabled).toBe(true)
    expect(pendant.closest('label')?.classList.contains('disabled')).toBe(true)
    faux.retenirRpc = false
    await act(async () => { faux.rpcEnAttente.splice(0).forEach((r) => r()) })
    expect((screen.getByLabelText('Déposer une nouvelle pièce', { selector: 'input[type="file"]' }) as HTMLInputElement).disabled).toBe(false)
  })

  it('déposer puis envoyer : la pièce créée est proposée ; un document ou un doublon ne l’est pas, et l’écran le dit', async () => {
    await monter()
    await ouvrir('PRLV FICTIF TELECOM')
    const champ = () => document.querySelector('input[type="file"]') as HTMLInputElement
    const fichier = new File(['%PDF-1.4 fictif'], 'recu-fictif.pdf', { type: 'application/pdf' })

    faux.depot = { statut: 'ok', cible: { type: 'piece', id: 'p-neuve' } }
    await act(async () => { fireEvent.change(champ(), { target: { files: [fichier] } }) })
    expect(faux.depots).toEqual(['recu-fictif.pdf'])
    expect(faux.rpcs).toEqual([{ nom: 'proposer_justificatif', args: { p_dossier_id: 'd1', p_ligne_bancaire_id: 'l1', p_piece_id: 'p-neuve' } }])
    expect(screen.getByRole('status').textContent).toBe(typo('Ta pièce est déposée et envoyée : ton cabinet la voit à côté de ce mouvement.'))

    faux.depot = { statut: 'ok', cible: { type: 'document', id: 'doc-neuf' } }
    await act(async () => { fireEvent.change(champ(), { target: { files: [fichier] } }) })
    expect(faux.rpcs).toHaveLength(1)
    expect(screen.getByRole('status').textContent).toContain('reconnu comme un document')

    faux.depot = { statut: 'doublon' }
    await act(async () => { fireEvent.change(champ(), { target: { files: [fichier] } }) })
    expect(faux.rpcs).toHaveLength(1)
    expect(screen.getByRole('status').textContent).toBe(typo('Ce fichier est déjà dans ton dossier : choisis-le dans la liste des pièces déjà déposées.'))

    faux.depot = { statut: 'ok', cible: { type: 'piece', id: 'p-autre' } }
    faux.refusRpc = 'L\'exercice 2025 est validé : un justificatif ne s\'y propose plus.'
    await act(async () => { fireEvent.change(champ(), { target: { files: [fichier] } }) })
    expect(screen.getByRole('status').textContent).toBe(typo('Ta pièce est déposée dans ton dossier, mais elle n’a pas été envoyée pour ce mouvement : '
      + 'L\'exercice 2025 est validé : un justificatif ne s\'y propose plus.'))
    expect(motsDuCabinet(texte())).toEqual([])
  })

  it('une pièce hors des bornes du seau : rien n’est déposé ni proposé, et l’écran dit son poids et la borne', async () => {
    await monter()
    await ouvrir('PRLV FICTIF TELECOM')
    faux.depotReel = true
    try {
      const champ = document.querySelector('input[type="file"]') as HTMLInputElement
      expect(champ.getAttribute('accept')).toBe('.pdf,.jpg,.jpeg,.png')
      const lourde = new File(['%PDF-1.7'], 'facture-scannee.pdf', { type: 'application/pdf' })
      Object.defineProperty(lourde, 'size', { value: 22 * 1024 * 1024 })
      await act(async () => { fireEvent.change(champ, { target: { files: [lourde] } }) })
      expect(faux.rpcs).toEqual([])
      expect(screen.getByRole('status').textContent)
        .toBe(typo('Ton fichier n’a pas été déposé : il pèse 22\u00a0Mo, au-delà des 20\u00a0Mo qu’une pièce peut peser'))
    } finally {
      faux.depotReel = false
    }
  })

  it('deux dépôts dans le même act : un seul part', async () => {
    await monter()
    await ouvrir('PRLV FICTIF TELECOM')
    faux.depot = { statut: 'ok', cible: { type: 'piece', id: 'p-neuve' } }
    const champ = document.querySelector('input[type="file"]') as HTMLInputElement
    const fichier = new File(['x'], 'recu.pdf', { type: 'application/pdf' })
    await act(async () => {
      fireEvent.change(champ, { target: { files: [fichier] } })
      fireEvent.change(champ, { target: { files: [fichier] } })
      fireEvent.change(champ, { target: { files: [fichier] } })
    })
    expect(faux.depots).toHaveLength(1)
    expect(faux.rpcs).toHaveLength(1)
  })
})

// « MON ANNÉE » (demande du cabinet du 16/11/2026, lib/analyseDeMaBanque.ts) : les entrées et les sorties mois par mois, la
// comparaison à l'année d'avant. Un mois que nul relevé contrôlé cohérent ne couvre se dit « non couvert », jamais 0 ; une
// lecture partielle tait toute la section. Rien de plus n'est lu que la vague de l'écran.
describe('« Mon année »', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-16T10:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })

  const section = () => screen.getByRole('heading', { name: 'Mon année' }).closest('section') as HTMLElement
  // Les espaces insécables de `formatMoney` (U+00A0, U+202F), que `\s` attrape, ramenés à l'espace.
  const enTexte = (e: Element | null) => (e?.textContent ?? '').replace(/\s/g, ' ')
  const moisDuTableau = (nom: string) => enTexte(within(section()).getByText(nom).closest('tr'))

  it('août couvert se compte ; un mois sans relevé contrôlé cohérent ne porte aucun chiffre ; la comparaison se tait et dit pourquoi', async () => {
    await monter()
    expect(new Set(faux.lectures)).toEqual(new Set(['lignes_bancaires', 'justificatifs_proposes', 'precisions_mouvements',
      'reglements_groupes', 'pieces', 'controles_releves_bancaires']))
    expect((within(section()).getByLabelText('Année') as HTMLSelectElement).value).toBe('2026')
    expect(moisDuTableau('août 2026')).toBe('août 20261 850,40 €84,20 €1 766,20 €couvert')
    // Septembre porte des mouvements, mais son seul relevé est incohérent : non couvert, aucun montant.
    expect(moisDuTableau('septembre 2026')).toBe('septembre 2026———non couvert')
    expect(moisDuTableau('décembre 2026')).toBe('décembre 2026———à venir')
    // Le mois civil en cours (parcours du praticien, 18/12/2026) : « en cours », sans chiffre, et rien ne réclame son relevé.
    expect(moisDuTableau('novembre 2026')).toBe('novembre 2026———en cours')
    expect(enTexte(section())).toContain('En cours : novembre 2026.')
    expect(enTexte(section())).not.toMatch(/Non couverts? : [^.]*novembre/)
    expect(enTexte(within(section()).getByTestId('totaux-de-l-annee')))
      .toBe('Sur les mois couverts de 2026 : entrées 1 850,40 €, sorties 84,20 €, différence 1 766,20 €.')
    expect(enTexte(within(section()).getByTestId('comparaison-de-l-annee')))
      .toBe('Pas de comparaison : le 1er janvier 2026 n’est couvert par aucun relevé contrôlé.')
    expect(enTexte(section())).toContain('Année incomplète : 1 mois sur 12 couverts en entier.')
    expect(enTexte(section())).not.toMatch(/0,00/)
    expect(motsDuCabinet(texte())).toEqual([])
    // Les douze mois repliés sous le cumul (parcours téléphone du 04/12/2026) : un résumé fermé, le cumul AVANT lui.
    const replie = within(section()).getByText('Le détail, mois par mois').closest('details') as HTMLDetailsElement
    expect(replie.open).toBe(false)
    expect(replie.querySelector('table[aria-label="Mois par mois, 2026"]')).not.toBeNull()
    expect(within(section()).getByTestId('totaux-de-l-annee').compareDocumentPosition(replie) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('le cumul à date contre la même période de l’année d’avant, en montants et en pourcentage ; l’année d’avant se choisit', async () => {
    faux.tables.controles_releves_bancaires = nues([
      controle({ id: 'k1', periode_debut: '2025-01-01', periode_fin: '2025-12-31', created_at: '2026-01-05T08:00:00Z' }),
      controle({ id: 'k2', periode_debut: '2026-01-01', periode_fin: '2026-11-10', created_at: '2026-11-12T08:00:00Z' }),
    ])
    faux.tables.lignes_bancaires = nues([
      mouvement({ id: 'a1', date: '2025-02-10', libelle: 'VIR FICTIF A', montant: 1000 }),
      mouvement({ id: 'a2', date: '2025-06-10', libelle: 'PRLV FICTIF A', montant: -400 }),
      mouvement({ id: 'a3', date: '2025-12-10', libelle: 'VIR FICTIF DECEMBRE', montant: 999 }),
      mouvement({ id: 'b1', date: '2026-02-10', libelle: 'VIR FICTIF B', montant: 1200 }),
      mouvement({ id: 'b2', date: '2026-06-10', libelle: 'PRLV FICTIF B', montant: -300 }),
    ])
    await monter()
    expect(enTexte(within(section()).getByTestId('comparaison-de-l-annee'))).toBe('Comparée à 2025'
      + 'Du 01/01/2026 au 10/11/2026, contre la même période de 2025 (du 01/01/2025 au 10/11/2025).'
      + 'Entrées : 1 200,00 €, contre 1 000,00 € en 2025 (+20 %)'
      + 'Sorties : 300,00 €, contre 400,00 € en 2025 (−25 %)'
      + 'Différence : 900,00 €, contre 600,00 € en 2025')
    expect(moisDuTableau('novembre 2026')).toBe('novembre 20260,00 €0,00 €0,00 €jusqu’au 10/11/2026')
    await act(async () => { fireEvent.change(within(section()).getByLabelText('Année'), { target: { value: '2025' } }) })
    expect(enTexte(within(section()).getByTestId('totaux-de-l-annee')))
      .toBe('Sur l’année 2025 : entrées 1 999,00 €, sorties 400,00 €, différence 1 599,00 €.')
    expect(enTexte(section())).toContain('Toute l’année 2025 est couverte par des relevés contrôlés.')
    expect(enTexte(within(section()).getByTestId('comparaison-de-l-annee')))
      .toBe('Pas de comparaison avec 2024 : ton relevé n’y est pas couvert sans interruption du 01/01/2024 au 31/12/2024.')
    // La période de la liste des mouvements n'a pas bougé : les deux choix sont indépendants.
    expect((screen.getByLabelText('Période') as HTMLSelectElement).value).toBe('2026')
  })

  it('en janvier, l’année en cours gardée : « Rien encore en 2027 », et un geste vers 2026 (CLI6-Q1 (B))', async () => {
    vi.setSystemTime(new Date('2027-01-05T10:00:00Z'))
    faux.tables.controles_releves_bancaires = nues([
      controle({ id: 'k2', periode_debut: '2026-01-01', periode_fin: '2026-12-31', created_at: '2027-01-03T08:00:00Z' }),
    ])
    faux.tables.lignes_bancaires = nues([mouvement({ id: 'b1', date: '2026-02-10', libelle: 'VIR FICTIF B', montant: 1200 })])
    await monter()
    expect((within(section()).getByLabelText('Année') as HTMLSelectElement).value).toBe('2027')
    expect(within(section()).getByTestId('rien-encore').textContent).toContain('Rien encore en 2027.')
    expect(within(section()).queryByTestId('totaux-de-l-annee')).toBeNull()
    await act(async () => { fireEvent.click(within(section()).getByRole('button', { name: 'Voir 2026' })) })
    expect((within(section()).getByLabelText('Année') as HTMLSelectElement).value).toBe('2026')
    expect(within(section()).queryByTestId('rien-encore')).toBeNull()
    expect(enTexte(within(section()).getByTestId('totaux-de-l-annee'))).toContain('Sur l’année 2026')
  })

  it.each([
    ['lignes_bancaires', 'Ton année ne s’affiche pas : tes mouvements n’ont pas pu être lus en entier. Recharge la page.'],
    ['controles_releves_bancaires', 'Ton année ne s’affiche pas : tes relevés contrôlés n’ont pas pu être lus en entier. Recharge la page.'],
  ])('%s lu en partie : la section le dit, et ne montre aucun chiffre', async (table, phrase) => {
    faux.muetApres = { [table]: 1 }
    await monter()
    expect(enTexte(section())).toBe(`Mon année${phrase}`)
    expect(within(section()).queryByRole('table')).toBeNull()
    expect(within(section()).queryByRole('combobox')).toBeNull()
  })

  // « Comparer les années » (demande du cabinet du 16/11/2026). 2025 : janvier à juin et août à décembre couverts, juillet non.
  // 2026 : janvier à octobre couverts, novembre jusqu'au 10. 2024 : un mouvement, aucun relevé.
  // REL-BQ1 (A), décision du cabinet du 14/12/2026 : le drapeau `COUVERTURE_RELUE_PREVUE` levé, un mois « couvert » se revérifie
  // à la lecture (lib/couvertureRelue.ts). Juillet et août 2026, un relevé contrôlé par mois, chaînés au matin et fidèles aux
  // mouvements posés ; le prélèvement d'août retiré depuis le contrôle.
  describe('le drapeau `COUVERTURE_RELUE_PREVUE` levé (REL-BQ1)', () => {
    beforeEach(() => {
      couverture.relue = true
      faux.tables.controles_releves_bancaires = nues([
        controle({ id: 'k7', periode_debut: '2026-07-01', periode_fin: '2026-07-31', solde_initial: 1000, somme_mouvements: -1208.5, solde_final: -208.5 }),
        controle({ id: 'k8', periode_debut: '2026-08-01', periode_fin: '2026-08-31', solde_initial: -208.5, somme_mouvements: 1766.2, solde_final: 1557.7 }),
      ])
    })
    afterEach(() => { couverture.relue = false })

    it('fidèles, juillet et août se comptent, comme le drapeau baissé', async () => {
      await monter()
      expect(moisDuTableau('juillet 2026')).toBe('juillet 20260,00 €1 208,50 €-1 208,50 €couvert')
      expect(moisDuTableau('août 2026')).toBe('août 20261 850,40 €84,20 €1 766,20 €couvert')
    })

    it('un mouvement retiré depuis le contrôle d’août : août se dit « non couvert », sans chiffre ; juillet se compte encore', async () => {
      faux.tables.lignes_bancaires = faux.tables.lignes_bancaires.filter((l) => l.id !== 'l4')
      await monter()
      expect(moisDuTableau('août 2026')).toBe('août 2026———non couvert')
      expect(moisDuTableau('juillet 2026')).toBe('juillet 20260,00 €1 208,50 €-1 208,50 €couvert')
      expect(enTexte(section())).not.toMatch(/1 850,40/)
    })

    it('baissé, le même relevé : août se compte encore, sans le prélèvement retiré (l’écran d’hier)', async () => {
      couverture.relue = false
      faux.tables.lignes_bancaires = faux.tables.lignes_bancaires.filter((l) => l.id !== 'l4')
      await monter()
      expect(moisDuTableau('août 2026')).toBe('août 20261 850,40 €0,00 €1 850,40 €couvert')
    })

    it('une somme que la base ne rend pas : « Mon année » se tait, comme sur une lecture partielle — jamais « non couvert »', async () => {
      faux.tables.controles_releves_bancaires[1].somme_mouvements = null
      await monter()
      expect(enTexte(section())).toContain('Ton année ne s’affiche pas : tes relevés contrôlés n’ont pas pu être lus en entier.')
      expect(within(section()).queryByText('août 2026')).toBeNull()
    })
  })

  describe('« Comparer les années »', () => {
    beforeEach(() => {
      faux.tables.controles_releves_bancaires = nues([
        controle({ id: 'k1', periode_debut: '2025-01-01', periode_fin: '2025-06-30' }),
        controle({ id: 'k2', periode_debut: '2025-08-01', periode_fin: '2025-12-31' }),
        controle({ id: 'k3', periode_debut: '2026-01-01', periode_fin: '2026-11-10' }),
      ])
      faux.tables.lignes_bancaires = nues([
        mouvement({ id: 'z1', date: '2024-05-02', libelle: 'VIR FICTIF ANCIEN', montant: 50 }),
        mouvement({ id: 'a1', date: '2025-01-10', libelle: 'VIR FICTIF A', montant: 1000 }),
        mouvement({ id: 'a2', date: '2025-01-20', libelle: 'PRLV FICTIF A', montant: -1500 }),
        mouvement({ id: 'a3', date: '2025-07-10', libelle: 'VIR FICTIF JUILLET', montant: 777 }),
        mouvement({ id: 'b1', date: '2026-01-12', libelle: 'VIR FICTIF B', montant: 1200 }),
        mouvement({ id: 'b2', date: '2026-11-05', libelle: 'VIR FICTIF NOVEMBRE', montant: 300 }),
      ])
    })
    const bloc = () => screen.getByTestId('comparer-les-annees')
    const caseDe = (annee: number) => within(bloc()).getByRole('checkbox', { name: String(annee) }) as HTMLInputElement
    const enTetes = () => within(bloc()).getAllByRole('columnheader').map((t) => t.textContent)
    const moisDeLaComparaison = (nom: string) => enTexte(within(bloc()).getByText(nom, { selector: 'td' }).closest('tr'))
    const courbes = () => [...bloc().querySelectorAll('svg.annee-banque-courbes g[data-annee]')].map((g) => g.getAttribute('data-annee'))

    it('d’emblée : l’année en cours et la précédente, en entrées ; un mois non couvert n’a ni point ni chiffre', async () => {
      await monter()
      expect(caseDe(2026).checked).toBe(true)
      expect(caseDe(2025).checked).toBe(true)
      expect(caseDe(2024).checked).toBe(false)
      expect(within(bloc()).getByRole('button', { name: 'Entrées' }).getAttribute('aria-pressed')).toBe('true')
      expect(courbes()).toEqual(['2026', '2025'])
      expect(enTetes()).toEqual(['Mois', '2026', '2025'])
      expect(moisDeLaComparaison('janvier')).toBe('janvier1 200,00 €1 000,00 €')
      expect(moisDeLaComparaison('juillet')).toBe('juillet0,00 €—')
      expect(moisDeLaComparaison('novembre')).toBe('novembre300,00 € (jusqu’au 10/11/2026)0,00 €')
      expect(moisDeLaComparaison('décembre')).toBe('décembreà venir0,00 €')
      // Onze points pour 2025 (juillet n'en a pas) ; novembre 2026, couvert en partie, a un point creux.
      const points = (annee: string) => bloc().querySelectorAll(`g[data-annee="${annee}"] circle`)
      expect(points('2025')).toHaveLength(11)
      expect(bloc().querySelectorAll('g[data-annee="2026"] circle.annee-banque-point-creux')).toHaveLength(1)
      // Le trou de juillet coupe la courbe de 2025 en deux traits.
      expect(bloc().querySelectorAll('g[data-annee="2025"] polyline')).toHaveLength(2)
      const svg = bloc().querySelector('svg.annee-banque-courbes') as SVGElement
      expect(svg.getAttribute('role')).toBe('img')
      expect(svg.querySelector('title')?.textContent).toContain('entrées de chaque mois, 2026, 2025')
      expect(svg.querySelector('desc')?.textContent).toContain('n’a pas de point')
      expect(enTexte(within(bloc()).getByRole('list', { name: 'Légende' })))
        .toBe('2026 — 1 500,00 € sur 11 mois couverts2025 — 1 000,00 € sur 11 mois couverts')
      expect(motsDuCabinet(texte())).toEqual([])
    })

    it('décocher retire la courbe et la colonne ; aucune case : une phrase, ni graphique ni tableau', async () => {
      await monter()
      await act(async () => { fireEvent.click(caseDe(2025)) })
      expect(courbes()).toEqual(['2026'])
      expect(enTetes()).toEqual(['Mois', '2026'])
      await act(async () => { fireEvent.click(caseDe(2026)) })
      expect(bloc().querySelector('svg')).toBeNull()
      expect(within(bloc()).queryByRole('table')).toBeNull()
      expect(enTexte(bloc())).toContain('Coche au moins une année pour voir sa courbe.')
    })

    it('la différence : les mêmes mois, une autre valeur, sous zéro aussi, et la ligne de zéro se voit', async () => {
      await monter()
      await act(async () => { fireEvent.click(within(bloc()).getByRole('button', { name: 'Différence' })) })
      expect(within(bloc()).getByRole('button', { name: 'Différence' }).getAttribute('aria-pressed')).toBe('true')
      expect(moisDeLaComparaison('janvier')).toBe('janvier1 200,00 €-500,00 €')
      expect(moisDeLaComparaison('juillet')).toBe('juillet0,00 €—')
      expect(bloc().querySelector('line.annee-banque-zero')).not.toBeNull()
      expect(enTexte(within(bloc()).getByRole('list', { name: 'Légende' }))).toContain('2025 — -500,00 € sur 11 mois couverts')
    })

    it('une année cochée sans aucun mois couvert : dans la légende, « aucun mois couvert », et « — » partout', async () => {
      await monter()
      await act(async () => { fireEvent.click(caseDe(2024)) })
      expect(courbes()).toEqual(['2026', '2025', '2024'])
      expect(enTexte(within(bloc()).getByRole('list', { name: 'Légende' }))).toContain('2024 — aucun mois couvert')
      expect(moisDeLaComparaison('mai')).toBe('mai0,00 €0,00 €—')
      expect(bloc().querySelectorAll('g[data-annee="2024"] circle, g[data-annee="2024"] polyline')).toHaveLength(0)
    })

    // Passage d'année (19/12/2026) : les années cochées d'emblée se calculaient au montage — la page ouverte le 31 décembre et
    // reprise passé minuit gardait l'année finie et celle d'avant. Rien coché ni décoché, elles suivent l'année en cours ;
    // un choix fait reste.
    it('passé minuit le 31 décembre, rien coché : l’année nouvelle et la précédente ; un choix fait ne bouge pas', async () => {
      vi.setSystemTime(new Date('2026-12-31T22:50:00Z'))
      await monter()
      expect(caseDe(2026).checked).toBe(true)
      expect(caseDe(2025).checked).toBe(true)
      vi.setSystemTime(new Date('2026-12-31T23:10:00Z'))
      // Un rendu de la section, par son choix d'année : la date se relit.
      await act(async () => { fireEvent.change(within(section()).getByLabelText('Année'), { target: { value: '2026' } }) })
      expect(caseDe(2027).checked).toBe(true)
      expect(caseDe(2026).checked).toBe(true)
      expect(caseDe(2025).checked).toBe(false)
      await act(async () => { fireEvent.click(caseDe(2025)) })
      vi.setSystemTime(new Date('2027-01-01T10:00:00Z'))
      await act(async () => { fireEvent.change(within(section()).getByLabelText('Année'), { target: { value: '2025' } }) })
      expect([2027, 2026, 2025].map((a) => caseDe(a).checked)).toEqual([true, true, true])
    })

    it('une lecture partielle : rien de la comparaison ne s’affiche', async () => {
      faux.muetApres = { controles_releves_bancaires: 1 }
      await monter()
      expect(screen.queryByTestId('comparer-les-annees')).toBeNull()
    })
  })

  it('aucun relevé contrôlé : rien à analyser, aucun chiffre', async () => {
    faux.tables.controles_releves_bancaires = []
    await monter()
    expect(enTexte(section())).toContain('Rien à analyser pour l’instant : ton cabinet n’a encore contrôlé le solde d’aucun relevé daté.')
    expect(within(section()).queryByRole('table')).toBeNull()
    expect(enTexte(section())).not.toMatch(/€/)
  })
})

// LE TRI PAR UN TOUCHER SUR L'EN-TÊTE (demande du cabinet du 16/11/2026, lib/triDesTableaux.ts) : les lignes, jamais le résumé.
describe('le tri des mouvements par l’en-tête', () => {
  it('croissant, décroissant, puis l’ordre d’origine, et aria-sort le dit', async () => {
    await monter()
    const origine = libelles()
    const enTete = () => screen.getByRole('button', { name: /^Montant/ })
    await act(async () => { fireEvent.click(enTete()) })
    expect(libelles()[0]).toBe('VIR FICTIF COMPTE PERSO')
    expect(libelles().at(-1)).toBe('VIR FICTIF ASSURANCE MALADIE')
    expect(enTete().closest('th')!.getAttribute('aria-sort')).toBe('ascending')
    await act(async () => { fireEvent.click(enTete()) })
    expect(libelles()[0]).toBe('VIR FICTIF ASSURANCE MALADIE')
    expect(enTete().closest('th')!.getAttribute('aria-sort')).toBe('descending')
    await act(async () => { fireEvent.click(enTete()) })
    expect(libelles()).toEqual(origine)
    expect(enTete().closest('th')!.getAttribute('aria-sort')).toBe('none')
  })
})
