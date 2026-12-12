import { describe, expect, it } from 'vitest'
import { venteCoupee } from './venteCoupee'
import { motsDuCabinet } from './espaceVentes'

// La phrase d'une facture ou d'un avoir parti sans réponse (relecture adverse du 12/12/2026) : aux mots de l'espace, nulle pour
// un refus rendu, que l'appelant dit comme avant.
describe('venteCoupee', () => {
  const coupure = { message: 'TypeError: Load failed' }
  it('le cabinet vouvoyé : ce qui est peut-être fait, et la liste à relire', () => {
    expect(venteCoupee('cabinet', coupure, 'validation')).toBe(
      'La connexion à internet s’est coupée avant la réponse : la facture est peut-être validée, sous son numéro. Relisez la liste une fois le réseau revenu, avant de recommencer.')
    expect(venteCoupee('cabinet', coupure, 'avoir')).toContain('l’avoir est peut-être créé')
    expect(venteCoupee('cabinet', coupure, 'brouillon')).toContain('le brouillon est peut-être enregistré')
  })
  it('le client tutoyé, sans un mot du cabinet', () => {
    for (const geste of ['brouillon', 'validation', 'avoir'] as const) {
      const dit = venteCoupee('client', coupure, geste)!
      expect(dit).toMatch(/Regarde tes factures/)
      expect(motsDuCabinet(dit)).toEqual([])
    }
  })
  it('un refus rendu : nul, dans les deux espaces', () => {
    expect(venteCoupee('cabinet', { message: 'Numérotation refusée' }, 'validation')).toBeNull()
    expect(venteCoupee('client', { message: 'Numérotation refusée' }, 'avoir')).toBeNull()
  })
})
