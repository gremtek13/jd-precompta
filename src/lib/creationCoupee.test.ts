import { describe, expect, it } from 'vitest'
import { issueDUneCreationCoupee, phraseDeLaCreationCoupee, type ObjetDeLaCreation } from './creationCoupee'
import { motsDuCabinet } from './espaceVentes'

// UNE CRÉATION OU UN IMPORT PARTI SANS RÉPONSE (relecture adverse de « Clients » et « Articles », 13/12/2026) : ce que la liste
// relue ajoute à celle d'avant dit si la base a écrit. Le jugement est pur : l'écran décide de ce qu'il ferme et de ce qu'il offre.
type Ligne = { id: string; nom: string }
const avant = new Set(['a', 'b'])
const A: Ligne = { id: 'a', nom: 'Ancien' }
const B: Ligne = { id: 'b', nom: 'Autre' }
const N: Ligne = { id: 'n', nom: 'Neuf' }
const toutes = () => true
const entiere = (...lignes: Ligne[]) => ({ lignes, complete: true })

describe('issueDUneCreationCoupee', () => {
  it('une ligne neuve qui est la nôtre, la liste lue en entier : faite', () => {
    expect(issueDUneCreationCoupee(avant, entiere(A, B, N), 1, (l) => l.nom === 'Neuf')).toBe('faite')
  })

  it('rien de neuf, la liste lue en entier : absente, le geste se refait', () => {
    expect(issueDUneCreationCoupee(avant, entiere(A, B), 1, toutes)).toBe('absente')
  })

  it('une relecture qui n’est pas revenue : inconnue', () => {
    expect(issueDUneCreationCoupee(avant, null, 1, toutes)).toBe('inconnue')
  })

  it('une liste relue en partie ne prouve rien, ni la ligne neuve ni son absence : inconnue', () => {
    expect(issueDUneCreationCoupee(avant, { lignes: [A, B, N], complete: false }, 1, toutes)).toBe('inconnue')
    expect(issueDUneCreationCoupee(avant, { lignes: [A, B], complete: false }, 1, toutes)).toBe('inconnue')
  })

  it('une ligne neuve qui n’est pas la nôtre (créée ailleurs entre-temps) : inconnue, rien ne se refait', () => {
    expect(issueDUneCreationCoupee(avant, entiere(A, B, N), 1, (l) => l.nom === 'Autre chose')).toBe('inconnue')
  })

  it('un import tout ou rien : toutes les lignes attendues, faite ; une partie seulement, inconnue ; aucune, absente', () => {
    const n2: Ligne = { id: 'n2', nom: 'Neuf 2' }
    const n3: Ligne = { id: 'n3', nom: 'Neuf 3' }
    expect(issueDUneCreationCoupee(avant, entiere(A, B, N, n2, n3), 3, toutes)).toBe('faite')
    expect(issueDUneCreationCoupee(avant, entiere(A, B, N, n2), 3, toutes)).toBe('inconnue')
    expect(issueDUneCreationCoupee(avant, entiere(A, B), 3, toutes)).toBe('absente')
  })

  it('une ligne d’avant qui disparaît de la liste ne fait pas une ligne neuve', () => {
    expect(issueDUneCreationCoupee(avant, entiere(A), 1, toutes)).toBe('absente')
  })
})

describe('phraseDeLaCreationCoupee', () => {
  const objets: ObjetDeLaCreation[] = ['client', 'article', 'import']

  it('inconnue : nulle, l’écran garde la phrase « peut-être enregistré »', () => {
    for (const o of objets) for (const e of ['cabinet', 'client'] as const) expect(phraseDeLaCreationCoupee('inconnue', o, e)).toBeNull()
  })

  it('faite : dite enregistrée ou importée, sans pronom, la même dans les deux espaces', () => {
    for (const o of objets) {
      const cabinet = phraseDeLaCreationCoupee('faite', o, 'cabinet')!
      expect(cabinet).toBe(phraseDeLaCreationCoupee('faite', o, 'client'))
      expect(cabinet).toMatch(/il est enregistré|ils sont importés/)
      expect(cabinet).not.toMatch(/\b(vous|tu|vos|tes)\b/i)
    }
  })

  it('absente : le cabinet vouvoyé, le client tutoyé et sans un mot du cabinet', () => {
    for (const o of objets) {
      expect(phraseDeLaCreationCoupee('absente', o, 'cabinet')).toMatch(/Vous pouvez recommencer\.$/)
      const client = phraseDeLaCreationCoupee('absente', o, 'client')!
      expect(client).toMatch(/Tu peux recommencer\.$/)
      expect(motsDuCabinet(client)).toEqual([])
    }
  })

  it('chaque phrase dit la coupure ET ce que la liste relue en a tranché', () => {
    expect(phraseDeLaCreationCoupee('faite', 'client', 'cabinet')).toBe(
      'La connexion à internet s’est coupée avant la réponse, mais la liste relue montre le client : il est enregistré.')
    expect(phraseDeLaCreationCoupee('absente', 'article', 'cabinet')).toBe(
      'La connexion à internet s’est coupée avant la réponse, mais la liste relue ne montre pas cet article : il n’est pas enregistré. Vous pouvez recommencer.')
    expect(phraseDeLaCreationCoupee('faite', 'import', 'client')).toContain('ils sont importés')
    expect(phraseDeLaCreationCoupee('absente', 'import', 'client')).toContain('rien n’est importé')
  })
})
