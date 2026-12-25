import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContexteDossier } from '../../test/exercicesValides'
import BanqueTab from './BanqueTab'
import { EmplacementPanneauDroit, FournisseurPanneauDroit } from '../../components/PanneauDroit'
import type { ANouveau, Immobilisation, LigneBancaire, Piece } from '../../lib/types'
import type { ModeleComptable } from '../../lib/engagement'
import { PLAN_DECALE } from '../../lib/planComptable'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'
import { NON_VALIDEE } from '../../test/ecritures'

// LE PAIEMENT DE LA DETTE REPRISE, DANS LA FICHE D'UN MOUVEMENT (BIENREPRIS-Q1 (C), derrière `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU`,
// baissé tant que la préparée n° 131 n'est pas en base). La composition et ses refus sont éprouvés à part
// (lib/paiementDeLaDetteReprise.test.ts) ; ici, le CÂBLAGE de l'onglet Banque : la facture d'un bien acquis avant l'ouverture,
// rapprochée d'un prélèvement de janvier, dit sa dette reprise et l'écriture de son paiement ; « Écrire le paiement de la dette
// reprise » part par `ecrire_paiement_de_la_dette_reprise` SEULE, avec l'écriture que la base recompose (le 512 et le 404 du
// PLAN du dossier, ici décalé), une fois pour deux clics dans le même `act`, puis l'onglet relit ; le refus que la base opposerait
// est dit avant le clic, le bouton grisé ; celui qui revient après le clic est dit ; une balance reprise sans dette au compte du
// rôle, ou lue en partie, n'offre rien ; drapeau baissé, rien n'est lu et la fiche est celle d'hier. Données FICTIVES.

const D = 'dossier-de-test'
const LECTURE_DES_A_NOUVEAUX = 'a_nouveaux|id, date, compte, sens, montant'

const drapeau = vi.hoisted(() => ({ leve: true }))
vi.mock('../../lib/paiementDeLaDetteReprise', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../../lib/paiementDeLaDetteReprise')>()
  return { ...reel, get PAIEMENT_DE_LA_DETTE_REPRISE_PREVU() { return drapeau.leve } }
})

const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, Record<string, unknown>[]>,
  // `table|colonnes` → N : le serveur ne rend que N lignes en annonçant le vrai total (une lecture INCOMPLÈTE).
  muet: {} as Record<string, number>,
  // Chaque lecture partie, `table|colonnes`.
  demandes: [] as string[],
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
  // Le refus que la base oppose au prochain appel, s'il en est un.
  erreurRpc: null as string | null,
}))

// L'état d'avant les comptes bancaires (un seul compte, la banque du plan) : la banque d'un mouvement par compte est éprouvée
// par les tests de MCB2 à MCB7.
vi.mock('../../lib/comptesBancaires', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/comptesBancaires')>()), COMPTES_BANCAIRES_PREVUS: false,
}))
vi.mock('../../lib/pdfText', () => ({ extractPdfLignes: async () => [] }))
vi.mock('../../lib/depot', () => ({ ouvrirJustificatif: async () => {} }))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn } = await import('../../test/filtresPostgrest')
  function chaine(table: string) {
    let operation = 'select'
    let unique = false
    let colonnes = '*'
    const predicats: ((l: Record<string, unknown>) => boolean)[] = []
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    const c: Record<string, unknown> = {}
    const soi = () => c
    Object.assign(c, {
      select: (lues?: string) => { if (operation === 'select') colonnes = lues ?? '*'; return c },
      order: soi, neq: soi, gte: soi, lte: soi, lt: soi, gt: soi, is: soi, not: soi, or: soi, limit: soi,
      eq: (colonne: string, valeur: unknown) => { predicats.push(predicatEq(colonne, valeur)); return c },
      in: (colonne: string, valeurs: unknown[]) => { predicats.push(predicatIn(colonne, valeurs)); return c },
      range: (d: number, f: number) => { debut = d; fin = f; return c },
      maybeSingle: () => { unique = true; return c },
      single: () => { unique = true; return c },
      update: () => { operation = 'update'; return c },
      insert: () => { operation = 'insert'; return c },
      upsert: () => { operation = 'upsert'; return c },
      delete: () => { operation = 'delete'; return c },
      then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => {
        if (operation !== 'select' || unique) return Promise.resolve({ data: null, error: null }).then(suite, echec)
        const cle = `${table}|${colonnes}`
        faux.demandes.push(cle)
        const toutes = filtrer(faux.parTable[table] ?? [], predicats)
        const muet = faux.muet[cle]
        const reponse = { data: toutes.slice(debut, Math.min(fin + 1, muet ?? Number.MAX_SAFE_INTEGER)), error: null, count: toutes.length }
        return Promise.resolve(reponse).then(suite, echec)
      },
    })
    return c
  }
  // Ce que fait `ecrire_paiement_de_la_dette_reprise` (la préparée n° 131), sans ses refus : l'écran les dit avant le clic, et
  // `erreurRpc` joue celui qui revient après. Ses lignes portent la pièce et le mouvement.
  const rpc = (nom: string, args: Record<string, unknown> = {}) => {
    faux.rpcs.push({ nom, args })
    if (faux.erreurRpc) return Promise.resolve({ data: null, error: { message: faux.erreurRpc } })
    if (nom === 'ecrire_paiement_de_la_dette_reprise') {
      const mouvement = (faux.parTable.lignes_bancaires ?? []).find((l) => l.id === args.p_ligne_bancaire_id) as Record<string, unknown>
      const lignes = args.p_ecritures as { compte: string; sens: string; montant: number; libelle: string }[]
      faux.parTable.ecritures_brouillon = [...(faux.parTable.ecritures_brouillon ?? []), ...lignes.map((l, i) => ({
        id: `dette-${i}`, dossier_id: D, piece_id: mouvement.piece_id, ligne_bancaire_id: mouvement.id, date: mouvement.date,
        compte: l.compte, libelle: l.libelle, montant: l.montant, sens: l.sens, statut: 'proposee', immobilisation_id: null,
        vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2026-12-20T10:00:00Z',
        encaissement_id: null, facture_id: null,
      }))]
      return Promise.resolve({ data: lignes.length, error: null })
    }
    return Promise.resolve({ data: null, error: null })
  }
  const functions = {
    invoke: async (nom: string) => {
      if (nom === 'banque-connexion') return { data: { configuree: false, connexion: null }, error: null }
      if (nom === 'plateforme-agreee') return { data: { connexion: null }, error: null }
      throw new Error(`Appel de fonction non attendu : ${nom}`)
    },
  }
  return { supabase: { from: (table: string) => chaine(table), rpc, functions } }
})

function mouvement(o: Partial<LigneBancaire> & Pick<LigneBancaire, 'id'>): LigneBancaire {
  return {
    dossier_id: D, compte_bancaire_id: 'cb-essai', date: '2025-01-20', montant: -1200, libelle: 'PRLV FICTIF', libelle_brut: null,
    statut: 'non_rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
    source_fichier: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
    reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2025-01-21T09:00:00Z',
    encaissements_de_factures: false, ...o,
  }
}
function piece(o: Partial<Piece> & Pick<Piece, 'id'>): Piece {
  return {
    dossier_id: D, uploaded_by: null, source: 'upload', storage_path: `${D}/facture.pdf`, nom_fichier: 'facture.pdf', storage_hash: null,
    date_piece: '2024-12-15', tiers: 'Mobilier fictif', montant_ht: null, montant_tva: null, montant_ttc: 1200, devise: 'EUR',
    montant_devise: null, taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null,
    vente_hors_des_factures: false, created_at: '2024-12-16T09:00:00Z', updated_at: '2024-12-16T09:00:00Z', ...o,
  }
}
function bien(o: Partial<Immobilisation> & Pick<Immobilisation, 'id'>): Immobilisation {
  return {
    dossier_id: D, piece_id: null, nature_id: null, libelle: 'Bureau fictif', valeur: 1200, date_acquisition: '2024-12-15',
    date_mise_en_service: '2024-12-15', duree_annees: 5, created_at: '2025-01-05T10:00:00Z', cumul_repris: null, cumul_repris_au: null, ...o,
  }
}
function aNouveau(id: string, compte: string, sens: 'debit' | 'credit', montant: number): ANouveau {
  return {
    id, dossier_id: D, date: '2025-01-01', compte, compte_origine: compte, libelle: `Compte ${compte}`, sens, montant,
    source_nom: 'balance-2024.csv', source_empreinte: 'e'.repeat(64), created_at: '2025-01-05T10:00:00Z', compte_lib: null, ecriture_lib: null,
  }
}

// Le prélèvement de janvier qui paie la facture du bureau, acquis le 15/12/2024 : la balance reprise du 01/01/2025 porte sa dette
// au compte des fournisseurs d'immobilisations du plan (404100, le plan décalé), et la banque au 512100.
const PRELEVEMENT = mouvement({ id: 'm-dette', libelle: 'PRLV MOBILIER FICTIF', statut: 'rapprochee', piece_id: 'p-bureau' })
const BALANCE_REPRISE = [aNouveau('an-1', '512100', 'debit', 3000), aNouveau('an-2', '404100', 'credit', 1200), aNouveau('an-3', '108000', 'credit', 1800)]

function poser(aNouveaux: ANouveau[] = BALANCE_REPRISE) {
  faux.muet = {}
  faux.demandes = []
  faux.rpcs = []
  faux.erreurRpc = null
  faux.parTable = {
    lignes_bancaires: [PRELEVEMENT] as unknown as Record<string, unknown>[],
    pieces: [piece({ id: 'p-bureau' })] as unknown as Record<string, unknown>[],
    immobilisations: [bien({ id: 'b-bureau', piece_id: 'p-bureau' })] as unknown as Record<string, unknown>[],
    a_nouveaux: aNouveaux as unknown as Record<string, unknown>[],
    ecritures_brouillon: [],
  }
}

beforeEach(() => {
  drapeau.leve = true
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T10:00:00Z'))
  poser()
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_DECALE, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }

function rendre() {
  return render(
    <FournisseurPanneauDroit>
      <ContexteDossier annee="toutes" valides={[]}>
        <BanqueTab dossierId={D} modele={TRESORERIE} assujettiTva={false} ventesParLesFactures={false} statutTva="exonere" codeNaf="86.90D" />
      </ContexteDossier>
      <EmplacementPanneauDroit />
    </FournisseurPanneauDroit>,
  )
}

const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })
const texteDuVolet = () => (volet().textContent ?? '').replace(/[\s\u00a0\u202f]+/g, ' ')
const ECRIRE = 'Écrire le paiement de la dette reprise'
const bouton = () => within(volet()).queryByRole('button', { name: ECRIRE }) as HTMLButtonElement | null
const relevesLus = () => faux.demandes.filter((d) => d.startsWith('lignes_bancaires|')).length

// La ligne du relevé, cherchée HORS de l'`act`, sous le filtre « Tous » (un mouvement rapproché n'est pas « à traiter »).
async function ouvrir(libelle: string) {
  const tous = await screen.findByRole('button', { name: 'Tous' })
  await act(async () => { tous.click() })
  const cellule = (await screen.findAllByText(libelle)).find((e) => e.closest('tr')?.classList.contains('clickable'))
  if (!cellule) throw new Error(`Aucune ligne du relevé ne porte « ${libelle} »`)
  await act(async () => { (cellule.closest('tr') as HTMLElement).click() })
}

describe('drapeau levé : la facture d’un bien repris, payée en janvier', () => {
  it('la fiche dit la dette reprise et l’écriture ; deux clics n’envoient qu’une fois l’écriture que la base recompose, puis l’onglet relit', async () => {
    rendre()
    await ouvrir('PRLV MOBILIER FICTIF')
    await waitFor(() => expect(bouton()).not.toBeNull())
    expect(texteDuVolet()).toContain('Cette pièce est la facture d’un bien acquis avant l’ouverture du dossier : elle n’écrit rien, la balance reprise portant sa dette au 404100 (1 200,00 €).')
    expect(texteDuVolet()).toContain('Son paiement s’écrit : 1 200,00 € au crédit du 512100, 1 200,00 € au débit du 404100.')
    expect(bouton()?.disabled).toBe(false)
    const avant = relevesLus()
    await act(async () => { bouton()?.click(); bouton()?.click() })
    await waitFor(() => expect(faux.rpcs).toHaveLength(1))
    expect(faux.rpcs[0].nom).toBe('ecrire_paiement_de_la_dette_reprise')
    expect(faux.rpcs[0].args.p_ligne_bancaire_id).toBe('m-dette')
    const ecriture = faux.rpcs[0].args.p_ecritures as { compte: string; sens: string; montant: number; libelle: string }[]
    expect(ecriture.map((l) => [l.compte, l.sens, l.montant])).toEqual([['512100', 'credit', 1200], ['404100', 'debit', 1200]])
    expect(new Set(ecriture.map((l) => l.libelle)).size).toBe(1)
    // Relu : l'écriture se dit écrite, le geste ne s'offre plus.
    await waitFor(() => expect(texteDuVolet()).toContain('Le paiement de cette dette est écrit : 1 200,00 € au crédit du 512100, 1 200,00 € au débit du 404100.'))
    expect(bouton()).toBeNull()
    expect(relevesLus()).toBeGreaterThan(avant)
  })

  it('le refus que la base opposerait est dit avant le clic, le bouton grisé : un paiement au-delà de la dette reprise', async () => {
    poser([aNouveau('an-1', '512100', 'debit', 3000), aNouveau('an-2', '404100', 'credit', 1000), aNouveau('an-3', '108000', 'credit', 2000)])
    rendre()
    await ouvrir('PRLV MOBILIER FICTIF')
    await waitFor(() => expect(bouton()).not.toBeNull())
    expect(texteDuVolet()).toContain('Ce paiement dépasserait la dette reprise au compte 404100 : 1 000,00 € repris, dont 0,00 € déjà payés depuis l\'ouverture.')
    expect(bouton()?.disabled).toBe(true)
    await act(async () => { bouton()?.click() })
    expect(faux.rpcs).toEqual([])
  })

  it('le refus qui revient après le clic est dit, puis l’onglet relit', async () => {
    const alertes: string[] = []
    vi.spyOn(window, 'alert').mockImplementation((m?: string) => { alertes.push(m ?? '') })
    faux.erreurRpc = 'L\'écriture de ce mouvement est validée : elle ne se remplace plus.'
    rendre()
    await ouvrir('PRLV MOBILIER FICTIF')
    await waitFor(() => expect(bouton()).not.toBeNull())
    const avant = relevesLus()
    await act(async () => { bouton()?.click() })
    await waitFor(() => expect(alertes).toHaveLength(1))
    expect(alertes[0]).toContain('Le paiement de la dette reprise n’a pas pu être écrit')
    expect(alertes[0]).toContain('elle ne se remplace plus')
    await waitFor(() => expect(relevesLus()).toBeGreaterThan(avant))
  })

  it('la balance reprise sans dette au compte du rôle : la raison dite, rien d’offert', async () => {
    poser([aNouveau('an-1', '512100', 'debit', 3000), aNouveau('an-2', '401000', 'credit', 1200), aNouveau('an-3', '108000', 'credit', 1800)])
    rendre()
    await ouvrir('PRLV MOBILIER FICTIF')
    await waitFor(() => expect(texteDuVolet()).toContain('la balance reprise ne porte aucune dette au compte des fournisseurs d’immobilisations du plan (404100)'))
    expect(bouton()).toBeNull()
  })

  it('les à-nouveaux lus en partie : dit, rien d’offert', async () => {
    faux.muet = { [LECTURE_DES_A_NOUVEAUX]: 1 }
    rendre()
    await ouvrir('PRLV MOBILIER FICTIF')
    await waitFor(() => expect(texteDuVolet()).toContain('Le paiement d’une dette reprise ne se propose pas'))
    expect(bouton()).toBeNull()
    expect(faux.rpcs).toEqual([])
  })
})

describe('drapeau baissé : la fiche d’hier', () => {
  it('rien n’est lu pour la dette reprise, rien ne se dit ni ne s’offre', async () => {
    drapeau.leve = false
    rendre()
    await ouvrir('PRLV MOBILIER FICTIF')
    await waitFor(() => expect(texteDuVolet()).toContain('Mobilier fictif'))
    expect(texteDuVolet()).not.toContain('bien acquis avant l’ouverture')
    expect(bouton()).toBeNull()
    expect(faux.demandes).not.toContain(LECTURE_DES_A_NOUVEAUX)
  })
})
