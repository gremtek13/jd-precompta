import { COUPURE_AVANT_LA_REPONSE } from './coupureDuReseau'
import { describe, expect, it, vi } from 'vitest'
import { scinderLeMotif } from './motifAuClient'
import { lireLesSituationsDuClient } from './situationsPublieesLecture'

// « MES COMPTES » (étape C4b) : la lecture qui lève (un réseau coupé, une réponse hors de sa forme) se dit au client par une
// phrase française ; le message technique, souvent anglais, ne va qu'en infobulle (`scinderLeMotif`, PRAT-Q1). Relecture
// adverse du 12/12/2026 : le `catch` rendait le message tel quel, et l'écran disait « Tes comptes ne s’affichent pas :
// Failed to fetch. ».
vi.mock('./supabase', () => ({
  supabase: {
    rpc: () => { throw new TypeError('Failed to fetch') },
    from: () => { throw new TypeError('Failed to fetch') },
  },
}))

describe('la lecture des situations du client', () => {
  it('une lecture qui lève dit une phrase française, le message technique à part', async () => {
    const lecture = await lireLesSituationsDuClient('d1')
    expect(lecture).toMatchObject({ dossierId: 'd1', etat: 'echec' })
    if (lecture.etat !== 'echec') throw new Error('attendu echec')
    const { phrase, technique } = scinderLeMotif(lecture.motif)
    expect(phrase).toBe('tes comptes n’ont pas pu être lus')
    expect(technique).toBe(COUPURE_AVANT_LA_REPONSE)
  })
})
