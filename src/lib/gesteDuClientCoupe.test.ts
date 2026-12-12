import { describe, expect, it } from 'vitest'
import { echecDUnGesteDuClient, gesteDuClientCoupe, PEUT_ETRE_FAIT, RELEVE_COUPEE } from './gesteDuClientCoupe'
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
    const phrases = [...(Object.keys(PEUT_ETRE_FAIT) as (keyof typeof PEUT_ETRE_FAIT)[]).map(gesteDuClientCoupe), RELEVE_COUPEE]
    for (const p of phrases) expect(motsDuCabinet(p)).toEqual([])
  })
})
