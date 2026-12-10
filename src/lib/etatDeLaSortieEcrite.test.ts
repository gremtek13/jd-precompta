import { describe, expect, it } from 'vitest'
import { phraseDeLaSortieEcrite } from './etatDeLaSortieEcrite'
import type { LigneDeLaSortie } from './ecrituresDeLaSortie'

const ligne = (compte: string): LigneDeLaSortie => ({ compte, sens: 'debit', montant: 10, libelle: 'Sortie' })

describe('la phrase de l’écriture à faire, accordée au nombre de lignes', () => {
  it('une ligne : tout au singulier', () => {
    expect(phraseDeLaSortieEcrite({ etat: 'a_ecrire', lignes: [ligne('657')] }))
      .toBe('L’écriture de la sortie n’est pas encore au brouillon : 1 ligne au journal des opérations diverses, datée du jour de la sortie.')
  })

  it('plusieurs lignes : « lignes » et « datées »', () => {
    expect(phraseDeLaSortieEcrite({ etat: 'a_ecrire', lignes: [ligne('657'), ligne('462'), ligne('218')] }))
      .toBe('L’écriture de la sortie n’est pas encore au brouillon : 3 lignes au journal des opérations diverses, datées du jour de la sortie.')
  })

  it('aucun « (s) » ne reste', () => {
    expect(phraseDeLaSortieEcrite({ etat: 'a_ecrire', lignes: [ligne('657'), ligne('462')] })).not.toMatch(/\(s\)/)
  })
})
