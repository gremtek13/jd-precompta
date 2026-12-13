import { describe, expect, it } from 'vitest'
import {
  AVERTISSEMENT_DEJA_PAYEES_SANS_ENCAISSEMENT, DEJA_PAYEES_SANS_OBJET, dejaPayeesSansEncaissement,
  detailDesDejaPayeesSansEncaissement, LIBELLE_DEJA_PAYEES_SANS_ENCAISSEMENT, type DejaPayeesDesControles,
} from './dejaPayeesSansEncaissement'
import type { EncaissementLu, LigneDeFacture, PartLue } from './encaissementsFactures'
import { formeDuGroupe } from './pluriel'
import type { FactureEmise } from './types'
import { facture as factureCii } from '../test/facturesCii'

// MANQ2Q1-Q5 (A), réponse du cabinet du 12/12/2026 : une facture validée dite déjà payée à son émission, que le registre des
// encaissements ne solde pas, se dit en attention dans la Vue d'ensemble et avant la validation, jamais un refus. Le jugement
// est celui de la pastille de l'onglet Factures (encaissementsAffichage.test.ts le garde) ; ce qui se garde ici : ce qui se
// tait, la frontière du dernier exercice validé, l'ordre, et les mots.

// 1 000 € HT à 20 % : 1 200,00 € TTC, validée, datée du 15/09/2026, dite déjà payée.
const LIGNE_CII = { ordre: 1, designation: 'Conseil', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 20 }
const ligne = (factureId: string, o: Partial<LigneDeFacture> = {}): LigneDeFacture => ({ facture_id: factureId, ...LIGNE_CII, ...o })
const payee = (o: Partial<FactureEmise> = {}): FactureEmise => factureCii([LIGNE_CII], { deja_payee: true, ...o })
const encaissement = (o: Partial<EncaissementLu> = {}): EncaissementLu => ({
  id: 'e1', dossier_id: 'd1', facture_id: 'f1', montant: 1200, ligne_bancaire_id: null, annule_id: null, retire_le: null, ...o,
})
const part = (o: Partial<PartLue> = {}): PartLue => ({ encaissement_id: 'e1', taux: 20, montant: 1200, ...o })
const lues = (o: Partial<Extract<DejaPayeesDesControles, { etat: 'lues' }>> = {}): DejaPayeesDesControles => ({
  etat: 'lues', factures: [payee()], lignes: [ligne('f1')], encaissements: [], parts: [], incomplete: null, ...o,
})

describe('dejaPayeesSansEncaissement', () => {
  it('dit la facture déjà payée que le registre ne solde pas, sous la pastille de l’onglet Factures', () => {
    expect(dejaPayeesSansEncaissement(lues(), [])).toEqual([
      { id: 'f1', numero: 'F2026-0001', dateEmission: '2026-09-15', pastille: 'À encaisser' },
    ])
    const enPartie = dejaPayeesSansEncaissement(lues({ encaissements: [encaissement({ montant: 600 })], parts: [part({ montant: 600 })] }), [])
    expect(enPartie).toHaveLength(1)
    expect(enPartie[0].pastille).toMatch(/^Encaissée en partie — 600,00\s€ sur 1\s200,00\s€$/)
  })

  it('se tait sur la facture que le registre solde ; un encaissement retiré ou d’une autre facture ne solde rien', () => {
    expect(dejaPayeesSansEncaissement(lues({ encaissements: [encaissement()], parts: [part()] }), [])).toEqual([])
    const retire = encaissement({ retire_le: '2026-10-08T10:00:00Z' })
    expect(dejaPayeesSansEncaissement(lues({ encaissements: [retire], parts: [part()] }), [])).toHaveLength(1)
    expect(dejaPayeesSansEncaissement(lues({ encaissements: [encaissement({ facture_id: 'f2' })], parts: [part()] }), [])).toHaveLength(1)
  })

  it('se tait sur une facture sans la case, un brouillon, un avoir, et une facture que ses avoirs couvrent', () => {
    const sansLaCase = factureCii([LIGNE_CII])
    expect(sansLaCase.deja_payee).toBeUndefined()
    for (const f of [sansLaCase, payee({ deja_payee: false }), payee({ statut: 'brouillon', numero: null }), payee({ type: 'avoir' })]) {
      expect(dejaPayeesSansEncaissement(lues({ factures: [f] }), [])).toEqual([])
    }
    // Un avoir validé du total : plus rien n'est attendu, la pastille se tait, l'attention aussi. En brouillon, il ne compte pas.
    const avoir: FactureEmise = { ...factureCii([LIGNE_CII]), id: 'a1', numero: 'A2026-0001', type: 'avoir', facture_origine_id: 'f1' }
    const lignes = [ligne('f1'), ligne('a1', { designation: 'Annulation', quantite: -1 })]
    expect(dejaPayeesSansEncaissement(lues({ factures: [payee(), avoir], lignes }), [])).toEqual([])
    expect(dejaPayeesSansEncaissement(lues({ factures: [payee(), { ...avoir, statut: 'brouillon' }], lignes }), [])).toHaveLength(1)
  })

  it('se tait sur une facture sans ligne lue : rien à encaisser qu’on sache dire', () => {
    expect(dejaPayeesSansEncaissement(lues({ lignes: [] }), [])).toEqual([])
  })

  it('se tait sur une facture datée du dernier exercice validé ou d’avant : son paiement ne s’y enregistrerait plus', () => {
    expect(dejaPayeesSansEncaissement(lues(), [2026])).toEqual([])
    expect(dejaPayeesSansEncaissement(lues(), [2024, 2026, 2025])).toEqual([])
    expect(dejaPayeesSansEncaissement(lues(), [2025])).toHaveLength(1)
    expect(dejaPayeesSansEncaissement(lues({ factures: [payee({ date_emission: '2027-01-04' })] }), [2026])).toHaveLength(1)
  })

  it('muette sur une lecture partielle, et sans objet le drapeau baissé', () => {
    expect(dejaPayeesSansEncaissement(lues({ incomplete: 'les encaissements n’ont pas pu être lus en entier' }), [])).toEqual([])
    expect(dejaPayeesSansEncaissement(DEJA_PAYEES_SANS_OBJET, [])).toEqual([])
  })

  it('dans l’ordre de leur date, puis de leur numéro', () => {
    const factures = [
      payee({ id: 'f3', numero: 'F2026-0003', date_emission: '2026-10-01' }),
      payee({ id: 'f1', numero: 'F2026-0001', date_emission: '2026-09-15' }),
      payee({ id: 'f2', numero: 'F2026-0002', date_emission: '2026-10-01' }),
    ]
    const dites = dejaPayeesSansEncaissement(lues({ factures, lignes: ['f1', 'f2', 'f3'].map((id) => ligne(id)) }), [])
    expect(dites.map((f) => f.numero)).toEqual(['F2026-0001', 'F2026-0002', 'F2026-0003'])
  })
})

describe('le détail et les mots du point et du préalable', () => {
  it('le détail nomme chaque facture, sa date et sa pastille ; rien sans facture', () => {
    expect(detailDesDejaPayeesSansEncaissement(dejaPayeesSansEncaissement(lues(), []))).toBe('F2026-0001 du 15/09/2026 (À encaisser)')
    expect(detailDesDejaPayeesSansEncaissement([{ id: 'x', numero: null, dateEmission: '2026-09-15', pastille: 'À encaisser' }]))
      .toBe('Facture sans numéro du 15/09/2026 (À encaisser)')
    expect(detailDesDejaPayeesSansEncaissement([])).toBeUndefined()
  })

  it('s’accordent à leur nombre, sans s’adresser à personne', () => {
    expect(formeDuGroupe(1, LIBELLE_DEJA_PAYEES_SANS_ENCAISSEMENT)).toBe('facture dite déjà payée à son émission sans son paiement '
      + 'au registre des encaissements — à enregistrer comme celui de toute facture')
    expect(formeDuGroupe(2, LIBELLE_DEJA_PAYEES_SANS_ENCAISSEMENT)).toBe('factures dites déjà payées à leur émission sans leur '
      + 'paiement au registre des encaissements — à enregistrer comme celui de toute facture')
    expect(formeDuGroupe(1, AVERTISSEMENT_DEJA_PAYEES_SANS_ENCAISSEMENT)).toMatch(/^facture dite déjà payée à son émission sans son paiement au registre des encaissements : elle reste « À encaisser » et relançable, sans le statut « Encaissée » chez la plateforme, /)
    expect(formeDuGroupe(2, AVERTISSEMENT_DEJA_PAYEES_SANS_ENCAISSEMENT)).toMatch(/^factures dites déjà payées à leur émission sans leur paiement au registre des encaissements : elles restent « À encaisser » et relançables, /)
    for (const texte of [LIBELLE_DEJA_PAYEES_SANS_ENCAISSEMENT, AVERTISSEMENT_DEJA_PAYEES_SANS_ENCAISSEMENT]) {
      expect(texte).not.toMatch(/\b(tu|te|ton|ta|tes|vous|votre|vos)\b/i)
    }
  })
})
