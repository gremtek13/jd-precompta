import { describe, expect, it } from 'vitest'
import type { NumerotationFec } from './fec'
import { lignesRegroupees, regroupementDuJournal } from './regroupementDesEcritures'

// nl-18#1 : une ligne du brouillon que le FEC scinde entre deux écritures (le repli `scinderParMode` d'un brouillon à régénérer :
// une charge de 100 € payée 60 € au relevé et 40 € par la caisse le même jour) portait un seul identifiant sous deux numéros ; la
// dernière occurrence l'emportait, et elle s'affichait à 100 € sous l'en-tête 40/40. Elle passe à part, hors des blocs.
type Ligne = { id: string; montant: number; sens: 'debit' | 'credit'; date: string }
const ligneFec = (e: Ligne, numero: number) => ({ ecriture: e, journal: 'BQ', numero, pieceRef: `P${numero}` }) as unknown as NumerotationFec['lignes'][number]

describe('regroupementDuJournal', () => {
  const X: Ligne = { id: 'X', montant: 100, sens: 'debit', date: '2026-03-10' }
  const B: Ligne = { id: 'B', montant: 60, sens: 'credit', date: '2026-03-10' }
  const C: Ligne = { id: 'C', montant: 40, sens: 'credit', date: '2026-03-10' }
  const numerotation = { lignes: [
    ligneFec({ ...X, montant: 60 }, 1), ligneFec(B, 1),
    ligneFec({ ...X, montant: 40 }, 2), ligneFec(C, 2),
  ] }

  it('une ligne scindée entre deux écritures n’est rangée sous aucune : elle passe hors des blocs', () => {
    const r = regroupementDuJournal(numerotation)
    expect(r.rang.has('X')).toBe(false)
    expect(r.ecriture.has('X')).toBe(false)
    const rendu = lignesRegroupees([X, B, C], r)
    expect(rendu.map((l) => l.ligne.id)).toEqual(['B', 'C', 'X'])
    expect(rendu[2].enTete).toBe('hors-fec')
    // Les en-têtes gardent l'écriture entière du fichier.
    expect(r.ecriture.get('B')).toMatchObject({ debitCentimes: 6000, creditCentimes: 6000 })
    expect(r.ecriture.get('C')).toMatchObject({ debitCentimes: 4000, creditCentimes: 4000 })
  })

  it('une ligne qui ne revient pas garde son bloc', () => {
    const r = regroupementDuJournal({ lignes: [ligneFec(X, 1), ligneFec({ ...B, montant: 100 }, 1)] })
    expect(lignesRegroupees([X, B], r).map((l) => [l.ligne.id, l.enTete === null ? null : typeof l.enTete === 'string' ? l.enTete : l.enTete.cle]))
      .toEqual([['X', 'BQ|1'], ['B', null]])
  })
})
