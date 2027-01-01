import { readFileSync } from 'node:fs'
import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import {
  CARACTERES_LUS_D_UN_TOUR, CARACTERES_LUS_D_UNE_QUESTION, MOTS_DES_ERREURS_DE_L_ASSISTANT, TOURS_LUS_PAR_LA_FONCTION,
  historiqueEnvoye, messageDErreurDeLAssistant, refusDeLaQuestion,
} from './assistantDuNavigateur'

// Les bornes que l'écran redit sont celles de la fonction : lues dans sa source, jamais recopiées de mémoire. Une fonction qui
// élargit sa fenêtre sans que l'écran suive ferait perdre du contexte ; une qui la resserre ferait envoyer pour rien.
const SOURCE = readFileSync(new URL('../../supabase/functions/agent-comptable/index.ts', import.meta.url), 'utf8')

function constante(nom: string): number {
  const trouvee = new RegExp(`const ${nom} = (\\d+)\\b`).exec(SOURCE)
  expect(trouvee, `${nom} introuvable dans agent-comptable`).not.toBeNull()
  return Number(trouvee![1])
}

describe('les bornes de la fonction, redites par l’écran', () => {
  it('le nombre de tours et la longueur d’un tour sont ceux de `historiqueDuClient`', () => {
    expect(TOURS_LUS_PAR_LA_FONCTION).toBe(constante('MAX_TOURS_HISTORIQUE'))
    expect(CARACTERES_LUS_D_UN_TOUR).toBe(constante('MAX_CARACTERES_TOUR'))
  })

  it('la longueur d’une question est celle que la fonction coupe', () => {
    const coupe = /const message = messageLu\?\.trim\(\)\.slice\(0, (\d+)\)/.exec(SOURCE)
    expect(coupe, 'la coupe de la question introuvable dans agent-comptable').not.toBeNull()
    expect(CARACTERES_LUS_D_UNE_QUESTION).toBe(Number(coupe![1]))
  })

  it('le fil envoyé ne garde que les derniers tours, chacun à sa borne', () => {
    const fil = Array.from({ length: 45 }, (_, i) => ({ role: i % 2 === 0 ? 'user' as const : 'assistant' as const, texte: `${i}:${'x'.repeat(9_000)}` }))
    const envoye = historiqueEnvoye(fil)
    expect(envoye).toHaveLength(TOURS_LUS_PAR_LA_FONCTION)
    expect(envoye[0].texte.startsWith('25:')).toBe(true)
    expect(envoye.every((t) => t.texte.length === CARACTERES_LUS_D_UN_TOUR)).toBe(true)
    expect(historiqueEnvoye([{ role: 'user', texte: 'court' }])).toEqual([{ role: 'user', texte: 'court' }])
  })

  it('une question plus longue que la borne se refuse en le disant ; à la borne, elle passe', () => {
    expect(refusDeLaQuestion(`  ${'a'.repeat(CARACTERES_LUS_D_UNE_QUESTION)}  `)).toBeNull()
    expect(refusDeLaQuestion('a'.repeat(20_000))).toMatch(/^Votre question compte 20\s000 caractères : l’assistant n’en lit que 4\s000\./)
  })
})

describe('ce que l’écran dit d’un refus de la fonction', () => {
  const http = (statut: number, corps: string) => new FunctionsHttpError(new Response(corps, { status: statut }))

  it('la phrase de la fonction, quand elle en a écrit une', async () => {
    for (const [statut, phrase] of [
      [402, 'Plafond mensuel d’usage de l’agent atteint pour ce cabinet.'],
      [403, 'Ce module n’est pas ouvert au cabinet de ce dossier.'],
      [404, 'Dossier introuvable.'],
      [503, 'Le plafond d’usage du cabinet n’a pas pu être vérifié.'],
      [504, 'La question a pris plus de deux minutes.'],
    ] as const) {
      expect(await messageDErreurDeLAssistant(http(statut, JSON.stringify({ error: phrase })))).toBe(phrase)
    }
  })

  it('un 401, du corps de la fonction ou de la passerelle, dit la session expirée', async () => {
    expect(await messageDErreurDeLAssistant(http(401, JSON.stringify({ error: 'Non authentifié.' })))).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.session)
    expect(await messageDErreurDeLAssistant(http(401, JSON.stringify({ code: 401, message: 'Invalid JWT' })))).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.session)
  })

  it('sans phrase, le statut — jamais le message anglais du client Supabase', async () => {
    expect(await messageDErreurDeLAssistant(http(504, '<html>Gateway Timeout</html>'))).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.delai)
    expect(await messageDErreurDeLAssistant(http(546, '{"code":"WORKER_LIMIT"}'))).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.delai)
    expect(await messageDErreurDeLAssistant(http(429, ''))).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.frequence)
    expect(await messageDErreurDeLAssistant(http(500, '{"error":""}'))).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.inconnue)
    // Un relais qui répond à la place de la fonction (502 à 530) perd la réponse comme le délai : la question a pu partir au modèle
    // et compter au plafond (erreurs-coupures#1, 01/01/2027) ; seul le 503 d'une fonction qui n'a pas démarré reste « indisponible ».
    // Ses mots à lui, sans délai supposé (jourb-6#2).
    expect(await messageDErreurDeLAssistant(new FunctionsRelayError(new Response('', { status: 502 })))).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.relais)
    expect(await messageDErreurDeLAssistant(http(503, '{"code":"BOOT_ERROR","message":"Function failed to start"}')))
      .toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.indisponible)
  })

  it('un relais qui répond aussitôt ne se dit ni « délai » ni « plus précise », et ne dit pas le plafond compté (jourb-6#2)', async () => {
    // Un 502 ou un 52x du relais arrive sans que la question ait forcément atteint la fonction : ni la cause (le délai), ni le
    // conseil (raccourcir la question), ni « compte » (certain) ne tiennent ; le 504 et le 546 gardent les leurs.
    for (const erreur of [new FunctionsRelayError(new Response('', { status: 502 })), http(522, '<html>Connection timed out</html>'),
      http(503, ''), http(502, 'error code: 502')]) {
      const phrase = await messageDErreurDeLAssistant(erreur)
      expect(phrase).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.relais)
      expect(phrase).not.toMatch(/délai|plus précise|compte au plafond/)
      expect(phrase).toMatch(/a pu compter au plafond/)
    }
    expect(await messageDErreurDeLAssistant(http(504, ''))).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.delai)
    expect(await messageDErreurDeLAssistant(http(546, '{"code":"WORKER_LIMIT"}'))).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.delai)
    // La phrase de la fonction l'emporte toujours, même sous un 502.
    expect(await messageDErreurDeLAssistant(http(502, JSON.stringify({ error: 'Le modèle n’a pas répondu.' })))).toBe('Le modèle n’a pas répondu.')
  })

  it('une connexion perdue se dit, et une erreur inconnue aussi, en français', async () => {
    expect(await messageDErreurDeLAssistant(new FunctionsFetchError(new TypeError('Failed to fetch')))).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.reseau)
    expect(await messageDErreurDeLAssistant({ message: 'boom' })).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.inconnue)
    expect(await messageDErreurDeLAssistant(null)).toBe(MOTS_DES_ERREURS_DE_L_ASSISTANT.inconnue)
  })
})
