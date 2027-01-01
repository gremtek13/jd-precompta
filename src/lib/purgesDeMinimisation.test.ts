import { describe, expect, it } from 'vitest'
import {
  DELAI_DES_CONVERSATIONS, DELAI_DES_EMPREINTES, PURGES_DE_MINIMISATION_PREVUES, confirmationDeLaPurge, lireLaPurgeable,
  lireLesPurgeables, phraseDeLIssue, phraseDuCompte, purger, purgerLesConversations, purgerLesEmpreintes,
  type ClientDesPurges, type FonctionDesPurges,
} from './purgesDeMinimisation'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'

// RGPD5-Q1 (A) et RGPD5-Q2 (A) : les deux purges de minimisation. Ces tests confrontent le module au texte de la migration, en
// production depuis le 29/11/2026 (270), et jouent ses deux états sur un faux client.

const EXPORTEE = 'supabase/schema/20261129160000_purges_de_minimisation.sql'
const textePrepare = () => fichiersDuSchema().find((f) => f.chemin === EXPORTEE)?.texte ?? ''

function faux(reponses: Partial<Record<FonctionDesPurges, { data: unknown; error: unknown }>>) {
  const vus: [string, unknown][] = []
  const client: ClientDesPurges = {
    rpc: async (fonction, args) => { vus.push([fonction, args]); return reponses[fonction] ?? { data: null, error: { message: 'absente' } } },
  }
  return { client, vus }
}

describe('les purges de minimisation (RGPD5-Q1, RGPD5-Q2)', () => {
  it('le drapeau est levé : la migration est dans l’export, et plus parmi les préparées', () => {
    expect(PURGES_DE_MINIMISATION_PREVUES).toBe(true)
    expect(textePrepare()).not.toBe('')
    expect(fichiersPrepares().some((f) => f.chemin.includes('_purges_de_minimisation.sql'))).toBe(false)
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
    expect(await lireLaPurgeable(client, 'empreintes', 'd', false)).toEqual({ etat: 'non_offerte' })
    expect(await purgerLesEmpreintes(client, 'd', false)).toEqual({ etat: 'non_offerte' })
    expect(await purgerLesConversations(client, 'd', false)).toEqual({ etat: 'non_offerte' })
    expect(await purger(client, 'conversations', 'd', false)).toEqual({ etat: 'non_offerte' })
    expect(vus).toEqual([])
  })

  it('sans le dernier paramètre, le drapeau du module décide : levé, les appels partent', async () => {
    const { client, vus } = faux({ empreintes_des_lots_purgeables: { data: 0, error: null }, purger_empreintes_des_lots: { data: 0, error: null } })
    expect(await lireLaPurgeable(client, 'empreintes', 'd')).toEqual({ etat: 'lu', nombre: 0 })
    expect(await purger(client, 'empreintes', 'd')).toEqual({ etat: 'faite', empreintes: 0 })
    expect(vus).toEqual([['empreintes_des_lots_purgeables', { p_dossier_id: 'd' }], ['purger_empreintes_des_lots', { p_dossier_id: 'd' }]])
  })

  it('le compte d’UNE purge : sa fonction seule, lu, ou illisible — jamais zéro sur une erreur', async () => {
    const lu = faux({ conversations_de_l_assistant_purgeables: { data: 4, error: null } })
    expect(await lireLaPurgeable(lu.client, 'conversations', 'd1', true)).toEqual({ etat: 'lu', nombre: 4 })
    expect(lu.vus).toEqual([['conversations_de_l_assistant_purgeables', { p_dossier_id: 'd1' }]])
    const refus = faux({ empreintes_des_lots_purgeables: { data: null, error: { message: 'Accès refusé à ce dossier.' } } })
    expect(await lireLaPurgeable(refus.client, 'empreintes', 'd', true)).toEqual({ etat: 'illisible', message: 'Accès refusé à ce dossier.' })
    const forme = faux({ empreintes_des_lots_purgeables: { data: -1, error: null } })
    expect((await lireLaPurgeable(forme.client, 'empreintes', 'd', true)).etat).toBe('illisible')
    const leve: ClientDesPurges = { rpc: () => { throw new Error('réseau') } }
    expect((await lireLaPurgeable(leve, 'empreintes', 'd', true)).etat).toBe('illisible')
  })

  it('le compte nul des empreintes ne nie pas un import déjà purgé (purges#2)', () => {
    // La base ne compte qu'un import qui porte ENCORE ses empreintes : un import purgé, aux années validées depuis plus
    // d'un an, sort du compte. La phrase ne dit donc que ce que le compte établit.
    const phrase = phraseDuCompte('empreintes', 0)
    expect(phrase).toContain('qui porte encore ses empreintes')
    expect(phrase).not.toContain('aucun import n’a toutes ses années validées')
  })

  it('les phrases : le compte, zéro compris, et l’issue — ce que la base a retiré, ou son refus', () => {
    expect(phraseDuCompte('empreintes', 0)).toMatch(/^Aucune empreinte/)
    expect(phraseDuCompte('empreintes', 3)).toContain('3 empreintes')
    expect(phraseDuCompte('conversations', 0)).toMatch(/^Aucune conversation/)
    expect(phraseDuCompte('conversations', 2)).toContain('2 conversations')
    expect(phraseDeLIssue({ etat: 'faite', empreintes: 2 })).toBe('2 empreintes de lots retirées.')
    expect(phraseDeLIssue({ etat: 'faite', empreintes: 0 })).toContain('plus rien à purger')
    expect(phraseDeLIssue({ etat: 'faite', conversations: 1, messages: 4 })).toBe('1 conversation retirée, avec 4 messages.')
    expect(phraseDeLIssue({ etat: 'faite', conversations: 0, messages: 0 })).toContain('plus rien à purger')
    expect(phraseDeLIssue({ etat: 'refusee', message: 'Accès refusé' })).toBe('La purge n’a pas été faite : Accès refusé')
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
    expect(confirmationDeLaPurge('empreintes', 2)).toContain('2 empreintes')
    expect(confirmationDeLaPurge('empreintes', 2)).toContain('ne se défait pas')
    expect(confirmationDeLaPurge('conversations', 3)).toContain('3 conversations')
    expect(confirmationDeLaPurge('conversations', 3)).toContain('tous leurs messages')
  })
})
