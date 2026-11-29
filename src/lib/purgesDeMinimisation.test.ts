import { describe, expect, it } from 'vitest'
import {
  DELAI_DES_CONVERSATIONS, DELAI_DES_EMPREINTES, PURGES_DE_MINIMISATION_PREVUES, confirmationDeLaPurge, lireLesPurgeables,
  purgerLesConversations, purgerLesEmpreintes, type ClientDesPurges, type FonctionDesPurges,
} from './purgesDeMinimisation'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'

// RGPD5-Q1 (A) et RGPD5-Q2 (A) : les deux purges de minimisation. Ces tests confrontent le module au texte de la migration
// préparée et jouent ses deux états sur un faux client.

const PREPAREE = 'supabase/preparees/20261129122000_purges_de_minimisation.sql'
const textePrepare = () => fichiersPrepares().find((f) => f.chemin === PREPAREE)?.texte ?? ''

function faux(reponses: Partial<Record<FonctionDesPurges, { data: unknown; error: unknown }>>) {
  const vus: [string, unknown][] = []
  const client: ClientDesPurges = {
    rpc: async (fonction, args) => { vus.push([fonction, args]); return reponses[fonction] ?? { data: null, error: { message: 'absente' } } },
  }
  return { client, vus }
}

describe('les purges de minimisation (RGPD5-Q1, RGPD5-Q2)', () => {
  it('le drapeau est baissé : la migration est préparée, pas appliquée, et l’export n’en porte rien', () => {
    expect(PURGES_DE_MINIMISATION_PREVUES).toBe(false)
    expect(textePrepare()).not.toBe('')
    expect(fichiersDuSchema().some((f) => f.chemin.includes('purges_de_minimisation'))).toBe(false)
  })

  it('le module redit la migration : ses quatre fonctions, leurs délais, la porte du facturé', () => {
    const texte = textePrepare()
    for (const f of ['empreintes_des_lots_purgeables', 'purger_empreintes_des_lots', 'conversations_de_l_assistant_purgeables', 'purger_conversations_de_l_assistant']) {
      expect(texte, f).toContain(`create function public.${f}(p_dossier_id uuid)`)
      expect(texte, f).toContain(`grant execute on function public.${f}(uuid) to authenticated;`)
    }
    expect(texte).toContain(`e.valide_le <= now() - ${DELAI_DES_EMPREINTES}`)
    expect(texte).toContain(`having max(c.created_at) < now() - ${DELAI_DES_CONVERSATIONS}`)
    expect(texte).toContain("perform set_config('jd.factures_assurance_maladie', v_import::text, true);")
  })

  it('le drapeau baissé, rien ne s’appelle', async () => {
    const { client, vus } = faux({})
    expect(await lireLesPurgeables(client, 'd', false)).toEqual({ etat: 'non_offertes' })
    expect(await lireLesPurgeables(client, 'd')).toEqual({ etat: 'non_offertes' })
    expect(await purgerLesEmpreintes(client, 'd')).toEqual({ etat: 'non_offerte' })
    expect(await purgerLesConversations(client, 'd')).toEqual({ etat: 'non_offerte' })
    expect(vus).toEqual([])
  })

  it('le drapeau levé : les deux comptes lus, ou illisibles — jamais zéro sur une erreur', async () => {
    const lu = faux({ empreintes_des_lots_purgeables: { data: 3, error: null }, conversations_de_l_assistant_purgeables: { data: 2, error: null } })
    expect(await lireLesPurgeables(lu.client, 'd1', true)).toEqual({ etat: 'lu', empreintes: 3, conversations: 2 })
    expect(lu.vus.map(([f]) => f).sort()).toEqual(['conversations_de_l_assistant_purgeables', 'empreintes_des_lots_purgeables'])
    const refus = faux({ empreintes_des_lots_purgeables: { data: null, error: { message: 'Accès refusé à ce dossier.' } }, conversations_de_l_assistant_purgeables: { data: 0, error: null } })
    expect(await lireLesPurgeables(refus.client, 'd', true)).toEqual({ etat: 'illisible', message: 'Accès refusé à ce dossier.' })
    const forme = faux({ empreintes_des_lots_purgeables: { data: '3', error: null }, conversations_de_l_assistant_purgeables: { data: 0, error: null } })
    expect((await lireLesPurgeables(forme.client, 'd', true)).etat).toBe('illisible')
  })

  it('le drapeau levé : chaque purge rend ce que la base a retiré, ou son refus', async () => {
    const ok = faux({ purger_empreintes_des_lots: { data: 2, error: null }, purger_conversations_de_l_assistant: { data: [{ conversations: 1, messages: 4 }], error: null } })
    expect(await purgerLesEmpreintes(ok.client, 'd1', true)).toEqual({ etat: 'faite', empreintes: 2 })
    expect(await purgerLesConversations(ok.client, 'd1', true)).toEqual({ etat: 'faite', conversations: 1, messages: 4 })
    expect(ok.vus).toEqual([['purger_empreintes_des_lots', { p_dossier_id: 'd1' }], ['purger_conversations_de_l_assistant', { p_dossier_id: 'd1' }]])
    const non = faux({})
    expect(await purgerLesEmpreintes(non.client, 'd', true)).toEqual({ etat: 'refusee', message: 'absente' })
    expect((await purgerLesConversations(faux({ purger_conversations_de_l_assistant: { data: [], error: null } }).client, 'd', true)).etat).toBe('refusee')
  })

  it('la confirmation nomme ce qui part, et ne s’offre pas sur rien', () => {
    expect(confirmationDeLaPurge('empreintes', 0)).toBeNull()
    expect(confirmationDeLaPurge('conversations', -1)).toBeNull()
    expect(confirmationDeLaPurge('empreintes', 2)).toContain('2 empreinte(s)')
    expect(confirmationDeLaPurge('empreintes', 2)).toContain('ne se défait pas')
    expect(confirmationDeLaPurge('conversations', 3)).toContain('3 conversation(s)')
    expect(confirmationDeLaPurge('conversations', 3)).toContain('tous leurs messages')
  })
})
