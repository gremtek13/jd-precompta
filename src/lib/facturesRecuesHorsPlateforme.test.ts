import { describe, expect, it } from 'vitest'
import {
  DETAIL_DES_FACTURES_HORS_PLATEFORME, estExaminee, facturesHorsPlateforme, nomDeLaFacture, nombreDeFacturesHorsPlateforme,
  phraseDeLaRechercheHorsPlateforme, phraseDesPiecesSansTexte, signalDuFournisseur, type PieceExaminee,
} from './facturesRecuesHorsPlateforme'

// FE-007 : ne compte qu'un signal LU — un numéro de TVA FR dont la clé est celle de son SIREN, ou un SIREN/SIRET nommé et valide —,
// jamais celui du dossier ; une pièce arrivée par la plateforme, une vente, une pièce d'avant le 01/09/2026 ne s'examinent pas.

const DOSSIER = '732829320'
const FOURNISSEUR = '552100554' // clé de TVA 96

const piece = (p: Partial<PieceExaminee>): PieceExaminee =>
  ({ id: 'p1', source: 'upload', type_piece: 'achat', date_piece: '2026-10-12', ...p })

describe('FE-007 — les pièces examinées', () => {
  it('une pièce d’achat déposée ou reçue par e-mail depuis le 01/09/2026, jamais par la plateforme', () => {
    expect(estExaminee(piece({}))).toBe(true)
    expect(estExaminee(piece({ source: 'email', date_piece: '2026-09-01' }))).toBe(true)
    expect(estExaminee(piece({ date_piece: '2026-08-31' }))).toBe(false)
    expect(estExaminee(piece({ date_piece: null }))).toBe(false)
    expect(estExaminee(piece({ source: 'plateforme' }))).toBe(false)
    expect(estExaminee(piece({ source: 'superpdp' }))).toBe(false)
    expect(estExaminee(piece({ type_piece: 'vente' }))).toBe(false)
    expect(estExaminee(piece({ type_piece: 'note_frais' }))).toBe(false)
  })
})

describe('FE-007 — le signal d’un fournisseur établi en France', () => {
  it('un numéro de TVA FR dont la clé est celle du SIREN, espaces compris', () => {
    expect(signalDuFournisseur(`TVA intracommunautaire : FR96${FOURNISSEUR}`, DOSSIER)).toBe('tva_fr')
    expect(signalDuFournisseur('N° TVA fr 96 552 100 554', DOSSIER)).toBe('tva_fr')
  })

  it('une clé fausse, un SIREN invalide ou le numéro du dossier ne disent rien', () => {
    expect(signalDuFournisseur(`FR11${FOURNISSEUR}`, DOSSIER)).toBeNull()
    expect(signalDuFournisseur('FR32123456789', DOSSIER)).toBeNull()
    expect(signalDuFournisseur(`Client : FR44${DOSSIER}`, DOSSIER)).toBeNull()
  })

  it('un SIREN ou un SIRET nommé et valide, jamais un nombre sans son nom', () => {
    expect(signalDuFournisseur(`SIRET : ${FOURNISSEUR}00013`, DOSSIER)).toBe('siren')
    expect(signalDuFournisseur('RCS Paris 552 100 554', DOSSIER)).toBe('siren')
    expect(signalDuFournisseur(`Commande ${FOURNISSEUR}`, DOSSIER)).toBeNull()
    expect(signalDuFournisseur('SIRET : 12345678900010', DOSSIER)).toBeNull()
    expect(signalDuFournisseur(`SIRET du client : ${DOSSIER}00074`, DOSSIER)).toBeNull()
  })

  it('un ticket ou une facture étrangère ne disent rien', () => {
    expect(signalDuFournisseur('TICKET CB 12,50 EUR MERCI', DOSSIER)).toBeNull()
    expect(signalDuFournisseur('VAT number DE123456789', DOSSIER)).toBeNull()
  })

  it('sans SIREN du dossier, rien n’est écarté', () => {
    expect(signalDuFournisseur(`FR44${DOSSIER}`, null)).toBe('tva_fr')
  })
})

describe('FE-007 — les factures reçues hors de la plateforme', () => {
  it('compte les seules examinées qui portent un signal, dit celles sans texte, par date', () => {
    const pieces = [
      piece({ id: 'b', date_piece: '2026-11-02' }),
      piece({ id: 'a', date_piece: '2026-10-01' }),
      piece({ id: 'sans-signal' }),
      piece({ id: 'sans-texte' }),
      piece({ id: 'plateforme', source: 'plateforme' }),
    ]
    const textes = [
      { piece_id: 'a', texte: `FR96${FOURNISSEUR}` },
      { piece_id: 'b', texte: 'Page 1' },
      { piece_id: 'b', texte: `SIREN ${FOURNISSEUR}` },
      { piece_id: 'sans-signal', texte: 'Ticket' },
      { piece_id: 'plateforme', texte: `FR96${FOURNISSEUR}` },
    ]
    const r = facturesHorsPlateforme(pieces, textes, DOSSIER)
    expect(r.factures).toEqual([
      { id: 'a', datePiece: '2026-10-01', signal: 'tva_fr' },
      { id: 'b', datePiece: '2026-11-02', signal: 'siren' },
    ])
    expect(r.sansTexte).toBe(1)
  })
})

describe('FE-007 — les mots', () => {
  const trouvees = (n: number, sansTexte = 0) => ({
    etat: 'trouvees' as const, dossierId: 'd', sansTexte,
    factures: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, datePiece: '2026-10-12', signal: 'tva_fr' as const })),
  })

  it('le nombre d’une recherche finie seulement', () => {
    expect(nombreDeFacturesHorsPlateforme(null)).toBe(0)
    expect(nombreDeFacturesHorsPlateforme({ etat: 'incomplete', dossierId: 'd', motif: 'coupée' })).toBe(0)
    expect(nombreDeFacturesHorsPlateforme(trouvees(2))).toBe(2)
  })

  it('des mots neutres, qui disent les cas légitimes jusqu’au 01/09/2027', () => {
    expect(DETAIL_DES_FACTURES_HORS_PLATEFORME).toMatch(/01\/09\/2027/)
    expect(DETAIL_DES_FACTURES_HORS_PLATEFORME).not.toMatch(/irrégul/i)
    expect(phraseDeLaRechercheHorsPlateforme(trouvees(2))).toMatch(/^2 pièces d’achat reçues hors de la plateforme portent/)
    expect(phraseDeLaRechercheHorsPlateforme({ etat: 'incomplete', dossierId: 'd', motif: 'coupée' })).toMatch(/rien ne se conclut/)
    expect(nomDeLaFacture({ datePiece: '2026-10-12', signal: 'tva_fr' })).toBe('Pièce du 12/10/2026 — numéro de TVA français lu, peut-être légitime avant le 01/09/2027')
    expect(nomDeLaFacture({ datePiece: '2027-09-01', signal: 'siren' })).toBe('Pièce du 01/09/2027 — SIREN ou SIRET lu')
  })

  it('ce qui n’a pas été examiné, après la recherche et s’il y en a', () => {
    expect(phraseDesPiecesSansTexte(null)).toBeNull()
    expect(phraseDesPiecesSansTexte(trouvees(0))).toBeNull()
    expect(phraseDesPiecesSansTexte(trouvees(0, 3))).toBe('3 pièces d’achat sans texte lu n’ont pas pu être examinées.')
  })
})
