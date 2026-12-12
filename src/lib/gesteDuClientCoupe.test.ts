import { describe, expect, it } from 'vitest'
import { echecDUnGesteDuClient, gesteDuClientCoupe, noteRetrouvee, paiementRetrouve, PEUT_ETRE_FAIT, RELEVE_COUPEE, SANS_TRACE_APRES_LA_COUPURE } from './gesteDuClientCoupe'
import type { PaiementDeclare } from './achatsClient'
import type { NoteDeFrais } from './notesDeFraisVue'
import type { SaisieDeNote } from './notesDeFrais'
import { motsDuCabinet } from './espaceVentes'

// Un geste du client parti sans réponse (relecture adverse du 12/12/2026) : la coupure, aux trois messages des navigateurs, dit
// ce qui est peut-être fait, jamais « n’est pas … » ni le message du moteur ; tout autre refus reste le sien, sous la phrase de
// l'écran. Données FICTIVES.

const COUPURES = ['TypeError: Load failed', 'TypeError: Failed to fetch', 'NetworkError when attempting to fetch resource.']

describe('l’échec d’un geste du client', () => {
  it('une connexion coupée dit ce qui est peut-être fait, en français, pour chaque geste et chaque navigateur', () => {
    for (const geste of Object.keys(PEUT_ETRE_FAIT) as (keyof typeof PEUT_ETRE_FAIT)[]) {
      for (const message of COUPURES) {
        const dit = echecDUnGesteDuClient({ message, code: '' }, geste, 'Ton paiement n’est pas déclaré', 'repli')
        expect(dit).toBe(gesteDuClientCoupe(geste))
        expect(dit).toContain(PEUT_ETRE_FAIT[geste].fait)
        expect(dit).not.toMatch(/fetch|failed|n’est pas/i)
      }
    }
  })

  it('un refus de la base reste le sien, sous la phrase de l’écran ; sans message, le repli', () => {
    expect(echecDUnGesteDuClient({ message: 'Cette facture est déjà payée.', code: '22023' }, 'paiement', 'Ton paiement n’est pas déclaré', 'repli'))
      .toBe('Ton paiement n’est pas déclaré : Cette facture est déjà payée.')
    expect(echecDUnGesteDuClient({}, 'reponse', 'Ta réponse n’est pas partie', 'refus de la base.'))
      .toBe('Ta réponse n’est pas partie : refus de la base.')
  })

  it('aucun mot du cabinet dans ce que le client lit', () => {
    const phrases = [...(Object.keys(PEUT_ETRE_FAIT) as (keyof typeof PEUT_ETRE_FAIT)[]).map(gesteDuClientCoupe), RELEVE_COUPEE,
      ...Object.values(SANS_TRACE_APRES_LA_COUPURE)]
    for (const p of phrases) expect(motsDuCabinet(p)).toEqual([])
  })
})

// Une réponse perdue se tranche par la liste relue (lot 5, 12/12/2026) : la ligne NEUVE du compte qui porte la saisie, rien d'autre.
const paiement = (p: Partial<PaiementDeclare>): PaiementDeclare => ({
  id: 'x2', dossier_id: 'd1', piece_id: 'p1', date_paiement: '2026-11-10', moyen: 'cheque', montant: 100.25, declare_par: 'u1',
  declare_le: '2026-11-11T09:00:00Z', retire_par: null, retire_le: null, ...p,
})
const saisiePaiement = { pieceId: 'p1', date: '2026-11-10', moyen: 'cheque', montant: 100.25 }

describe('un paiement déclaré dont la réponse s’est perdue', () => {
  it('se retrouve sur une ligne neuve, du compte, non retirée, qui porte la saisie au centime', () => {
    expect(paiementRetrouve(new Set(['x1']), [paiement({})], 'u1', saisiePaiement)).toBe(true)
    // Le montant d'une colonne numeric peut revenir en texte ; il se compare en centimes.
    expect(paiementRetrouve(new Set(), [paiement({ montant: '100.25' as unknown as number })], 'u1', saisiePaiement)).toBe(true)
  })
  it('ne se confond ni avec une ligne d’avant, ni celle d’un autre, ni une retirée, ni une autre saisie', () => {
    expect(paiementRetrouve(new Set(['x2']), [paiement({})], 'u1', saisiePaiement)).toBe(false)
    expect(paiementRetrouve(new Set(), [paiement({ declare_par: 'u2' })], 'u1', saisiePaiement)).toBe(false)
    expect(paiementRetrouve(new Set(), [paiement({ retire_le: '2026-11-12T00:00:00Z' })], 'u1', saisiePaiement)).toBe(false)
    expect(paiementRetrouve(new Set(), [paiement({ montant: 100.26 })], 'u1', saisiePaiement)).toBe(false)
    expect(paiementRetrouve(new Set(), [paiement({ piece_id: 'p2' })], 'u1', saisiePaiement)).toBe(false)
    expect(paiementRetrouve(new Set(), [paiement({ moyen: 'virement' })], 'u1', saisiePaiement)).toBe(false)
    expect(paiementRetrouve(new Set(), [paiement({})], 'u1', { ...saisiePaiement, montant: null })).toBe(false)
  })
})

const note = (n: Partial<NoteDeFrais>): NoteDeFrais => ({
  id: 'n2', dossier_id: 'd1', auteur: 'u1', beneficiaire_salarie: null, date_depense: '2026-11-11', nature: 'repas',
  motif: 'Déjeuner fictif', montant_ttc: 30.5, montant_tva: 0, distance_km: null, vehicule_type: null, puissance_fiscale: null,
  electrique: null, piece_id: null, etat: 'brouillon', version: 1, cree_le: '2026-11-11T10:00:00Z', soumise_le: null,
  approuvee_le: null, refusee_le: null, motif_refus: null, remboursee_le: null, date_remboursement: null, moyen_remboursement: null,
  ...n,
})
const saisieNote: SaisieDeNote = {
  dateDepense: '2026-11-11', nature: 'repas', motif: 'Déjeuner fictif', montantTtc: 30.5, montantTva: null, beneficiaireSalarie: null,
  pieceId: null, distanceKm: null, vehicule: null,
}

describe('un brouillon neuf dont la réponse s’est perdue', () => {
  it('se retrouve sur un brouillon neuf du compte qui porte la saisie', () => {
    expect(noteRetrouvee(new Set(['n1']), [note({})], 'u1', saisieNote)).toBe(true)
  })
  it('ne se confond ni avec une note d’avant, ni celle d’un autre, ni une soumise, ni une autre saisie', () => {
    expect(noteRetrouvee(new Set(['n2']), [note({})], 'u1', saisieNote)).toBe(false)
    expect(noteRetrouvee(new Set(), [note({ auteur: 'u2' })], 'u1', saisieNote)).toBe(false)
    expect(noteRetrouvee(new Set(), [note({ etat: 'soumise' })], 'u1', saisieNote)).toBe(false)
    expect(noteRetrouvee(new Set(), [note({ motif: 'Autre' })], 'u1', saisieNote)).toBe(false)
    expect(noteRetrouvee(new Set(), [note({ montant_ttc: 30.51 })], 'u1', saisieNote)).toBe(false)
    expect(noteRetrouvee(new Set(), [note({ beneficiaire_salarie: 'Salarié fictif' })], 'u1', saisieNote)).toBe(false)
    expect(noteRetrouvee(new Set(), [note({ piece_id: 'p1' })], 'u1', saisieNote)).toBe(false)
    expect(noteRetrouvee(new Set(), [note({})], 'u1', { ...saisieNote, montantTtc: null })).toBe(false)
  })
})
