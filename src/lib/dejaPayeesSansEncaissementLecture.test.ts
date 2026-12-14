import { afterEach, describe, expect, it, vi } from 'vitest'
import { lireLesDejaPayeesDesControles } from './dejaPayeesSansEncaissementLecture'
import type { ListesDesVentes } from './tuilesVentes'
import { facture as factureCii } from '../test/facturesCii'

// Ce que la Vue d'ensemble et les préalables de la validation lisent pour dire une facture déjà payée sans son paiement au
// registre (MANQ2Q1-Q5 (A)) : RIEN le drapeau baissé (la colonne `deja_payee`, en base depuis la n° 44 (317), n'y est pas lue), pas
// même un appel ; levé, les listes de l'onglet Factures par sa lecture même, et le motif de la première lue en partie.

const faux = vi.hoisted(() => ({ drapeau: false, appels: [] as string[], lever: false, listes: null as unknown }))

vi.mock('./factureDejaPayee', async (original) => ({
  ...await original<typeof import('./factureDejaPayee')>(),
  get FACTURE_DEJA_PAYEE_PREVUE() { return faux.drapeau },
}))
vi.mock('./ventesLecture', () => ({
  lireLesVentesDuDossier: (dossierId: string) => {
    faux.appels.push(dossierId)
    return faux.lever ? Promise.reject(new Error('lecture rompue')) : Promise.resolve(faux.listes)
  },
}))

afterEach(() => { faux.drapeau = false; faux.appels = []; faux.lever = false; faux.listes = null; vi.restoreAllMocks() })

const listes = (o: Partial<ListesDesVentes> = {}): ListesDesVentes => ({
  factures: [factureCii([{ ordre: 1, designation: 'Conseil', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 20 }], { deja_payee: true })],
  facturesIncompletes: null,
  transmissions: [],
  transmissionsIncompletes: null,
  lignes: [{ facture_id: 'f1', ordre: 1, designation: 'Conseil', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 20 }],
  encaissements: [],
  parts: [],
  encaissementsIncomplets: null,
  declarations: [],
  evenementsSuperpdp: [],
  declarationsIncompletes: 'les déclarations n’ont pas été lues',
  statutsLus: [],
  statutsIncomplets: 'les statuts n’ont pas été lus',
  ...o,
})

describe('lireLesDejaPayeesDesControles', () => {
  it('le drapeau baissé : sans objet, sans un appel', async () => {
    expect(await lireLesDejaPayeesDesControles('d1')).toEqual({ etat: 'sans_objet' })
    expect(faux.appels).toEqual([])
  })

  it('levé : les listes de l’onglet Factures, entières ; les déclarations et les statuts n’y comptent pas', async () => {
    faux.drapeau = true
    const v = listes()
    faux.listes = v
    expect(await lireLesDejaPayeesDesControles('d1')).toEqual({
      etat: 'lues', factures: v.factures, lignes: v.lignes, encaissements: v.encaissements, parts: v.parts, incomplete: null,
    })
    expect(faux.appels).toEqual(['d1'])
  })

  it('levé : le motif des factures lues en partie d’abord, puis celui des lignes, du registre ou de ses parts', async () => {
    faux.drapeau = true
    faux.listes = listes({ facturesIncompletes: 'factures lues en partie', encaissementsIncomplets: 'registre lu en partie' })
    expect(await lireLesDejaPayeesDesControles('d1')).toMatchObject({ etat: 'lues', incomplete: 'factures lues en partie' })
    faux.listes = listes({ encaissementsIncomplets: 'registre lu en partie' })
    expect(await lireLesDejaPayeesDesControles('d1')).toMatchObject({ etat: 'lues', incomplete: 'registre lu en partie' })
  })

  it('levé, une lecture qui lève : rien ne se rejette, des listes vides lues en partie, avec leur motif', async () => {
    faux.drapeau = true
    faux.lever = true
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await lireLesDejaPayeesDesControles('d1')).toEqual({
      etat: 'lues', factures: [], lignes: [], encaissements: [], parts: [],
      incomplete: 'les factures du dossier et leurs encaissements n’ont pas pu être lus',
    })
    expect(journal).toHaveBeenCalledTimes(1)
  })
})
