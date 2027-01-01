import { describe, expect, it } from 'vitest'
import { MORCEAU_NON_CHARGE } from './coupureDuReseau'
import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js'
import { MOTS_DES_REFUS_DES_FONCTIONS, extraireErreurFonction } from './invokeErreur'

// Le point de passage UNIQUE de tous les messages d'erreur d'Edge Function de l'application —
// treize appels y mènent — et il n'avait aucun test.
//
// Ce qui rend l'absence coûteuse : une régression ici ne casse rien visiblement. Elle fait
// simplement retomber chaque écran sur son message de repli, qui est plausible. C'est mot pour mot
// le défaut que cette fonction a été écrite pour corriger (« Le SIRET de l'émetteur est manquant »
// affiché en « Une erreur est survenue »), et il avait vécu depuis le début du projet sans que
// personne le voie.
//
// `invokeErreur.ts` n'importe pas `supabase.ts`, donc aucun faux client n'est nécessaire : la
// fonction se teste avec de vraies `Response`, comme celles que `FunctionsHttpError` transporte.

const erreurAvecCorps = (corps: unknown, statut = 400) =>
  ({ context: new Response(JSON.stringify(corps), { status: statut }) })

describe('extraireErreurFonction', () => {
  // LA RAISON D'ÊTRE DE LA FONCTION. supabase-js lève avant d'avoir lu le corps, donc `data` est nul
  // et le vrai message n'existe que dans `error.context`.
  it('rend le message que la fonction Edge a réellement répondu', async () => {
    const e = erreurAvecCorps({ error: "Le SIRET de l'émetteur est manquant." })
    expect(await extraireErreurFonction(e, 'repli')).toBe("Le SIRET de l'émetteur est manquant.")
  })

  it('retombe sur le repli quand le corps JSON ne porte pas de champ `error`', async () => {
    expect(await extraireErreurFonction(erreurAvecCorps({ message: 'ailleurs' }), 'repli')).toBe('repli')
  })

  // `typeof === 'string'` et pas seulement la présence du champ : un `error` numérique ou objet
  // rendu tel quel afficherait « [object Object] » à l'utilisateur.
  it("refuse un champ `error` qui n'est pas une chaîne", async () => {
    expect(await extraireErreurFonction(erreurAvecCorps({ error: 500 }), 'repli')).toBe('repli')
    expect(await extraireErreurFonction(erreurAvecCorps({ error: { code: 'x' } }), 'repli')).toBe('repli')
  })

  // Le cas que le `try/catch` du code garde : une passerelle qui répond du HTML, un timeout de la
  // plateforme. `.json()` lève alors, et la fonction ne doit pas emporter l'écran avec elle.
  it('survit à un corps qui n’est pas du JSON', async () => {
    const e = { context: new Response('<html>500 Internal Server Error</html>', { status: 500 }) }
    expect(await extraireErreurFonction(e, 'Service indisponible.')).toBe('Service indisponible.')
  })

  // UNE RESPONSE NE SE LIT QU'UNE FOIS. Le commentaire du module insiste sur « la Response brute,
  // jamais consommée à ce stade » ; si elle l'a été, `.json()` lève — et c'est justement ce que le
  // `catch` doit absorber plutôt que de propager.
  it('survit à une Response déjà consommée', async () => {
    const reponse = new Response(JSON.stringify({ error: 'perdu' }), { status: 400 })
    await reponse.text()
    expect(await extraireErreurFonction({ context: reponse }, 'repli')).toBe('repli')
  })

  // LE MESSAGE D'UNE ERROR N'EST JAMAIS RENDU (12/12/2026) : `invoke()` ne rend que celles de supabase-js, en anglais (« Edge
  // Function returned a non-2xx status code »), ou celle d'un `JSON.parse` sur une réponse 2xx tronquée — jamais une phrase
  // écrite pour l'écran.
  it('ne rend jamais le message d’une Error : le repli de l’appelant', async () => {
    expect(await extraireErreurFonction(new Error('Edge Function returned a non-2xx status code'), 'repli')).toBe('repli')
    expect(await extraireErreurFonction(new SyntaxError('Unexpected end of JSON input'), 'repli')).toBe('repli')
    expect(await extraireErreurFonction(new Error(''), 'repli')).toBe('repli')
  })

  it('retombe sur le repli sur tout ce qui n’est ni contexte ni Error', async () => {
    for (const e of [null, undefined, 'une chaîne', 42, { context: 'pas une Response' }]) {
      expect(await extraireErreurFonction(e, 'repli'), String(e)).toBe('repli')
    }
  })

  // LE PARAMÈTRE PAR DÉFAUT, qu'aucun appelant de test n'exerçait — c'est l'angle mort que
  // CLAUDE.md nomme (« quand une fonction testée a une valeur par défaut, elle mérite son propre
  // test »), et ici il n'y avait même pas de test du tout.
  it('a un repli par défaut, en français et non vide', async () => {
    const message = await extraireErreurFonction(null)
    expect(message).toBe('Une erreur est survenue.')
  })

  // Le contexte l'emporte sur le message de l'Error : `FunctionsHttpError` porte les deux, et son
  // propre message ne dit que « Edge Function returned a non-2xx status code ».
  it('préfère le corps de la réponse au message de l’Error qui la porte', async () => {
    const e = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
      context: new Response(JSON.stringify({ error: 'Plafond de coût atteint.' }), { status: 402 }),
    })
    expect(await extraireErreurFonction(e, 'repli')).toBe('Plafond de coût atteint.')
  })

  // Le corps se lit sur une COPIE : AccesTab, EquipePage, receptionPlateforme et ConnexionBancaireCard en relisent les
  // drapeaux ou le marqueur après (ils en prennent aussi leur propre copie, avant).
  it('lit la phrase sur une copie : le corps reste lisible après', async () => {
    const reponse = new Response(JSON.stringify({ error: 'Refusé.', definitif: true }), { status: 409 })
    expect(await extraireErreurFonction({ context: reponse }, 'repli')).toBe('Refusé.')
    expect(await reponse.json()).toEqual({ error: 'Refusé.', definitif: true })
  })
})

describe('un refus sans phrase de la fonction se dit en français, par sa cause', () => {
  const http = (statut: number, corps: string) => new FunctionsHttpError(new Response(corps, { status: statut }))
  const ANGLAIS = /Edge Function|non-2xx|Failed to send|Relay Error/

  it('un 401 dit la session expirée, que le refus vienne de la passerelle ou de la fonction', async () => {
    expect(await extraireErreurFonction(http(401, JSON.stringify({ code: 401, message: 'Invalid JWT' })), 'repli'))
      .toBe(MOTS_DES_REFUS_DES_FONCTIONS.session)
    expect(await extraireErreurFonction(http(401, JSON.stringify({ error: 'Non authentifié.' })), 'repli'))
      .toBe(MOTS_DES_REFUS_DES_FONCTIONS.session)
  })

  it('429, 504 et 546, et les relais de 502 à 530 sans phrase : leur cause ; tout autre statut : le repli', async () => {
    expect(await extraireErreurFonction(http(429, ''), 'repli')).toBe(MOTS_DES_REFUS_DES_FONCTIONS.frequence)
    expect(await extraireErreurFonction(http(504, '<html>Gateway Timeout</html>'), 'repli')).toBe(MOTS_DES_REFUS_DES_FONCTIONS.delai)
    expect(await extraireErreurFonction(http(546, '{"code":"WORKER_LIMIT"}'), 'repli')).toBe(MOTS_DES_REFUS_DES_FONCTIONS.delai)
    expect(await extraireErreurFonction(http(500, ''), 'repli')).toBe('repli')
    expect(await extraireErreurFonction(http(501, ''), 'repli')).toBe('repli')
    expect(await extraireErreurFonction(http(531, ''), 'repli')).toBe('repli')
    expect(await extraireErreurFonction(http(400, '{"message":"Bad Request"}'), 'repli')).toBe('repli')
  })

  // UN RELAIS QUI RÉPOND À LA PLACE DE LA FONCTION (erreurs-coupures#1, 01/01/2027 ; COUP-Q1 (A)). La fonction a pu écrire — l'e-mail
  // parti chez Resend, la facture déposée — avant que sa réponse se perde : « indisponible, réessayez » faisait recommencer, et
  // partir un second e-mail. L'issue inconnue se dit comme le délai passé, que les appelants relisent.
  it('une erreur de relais (502, 503 d’un relais, 520 à 530) sans phrase se dit comme une réponse perdue', async () => {
    expect(await extraireErreurFonction(new FunctionsRelayError(new Response('', { status: 502 })), 'repli'))
      .toBe(MOTS_DES_REFUS_DES_FONCTIONS.delai)
    for (const statut of [502, 503, 505, 520, 521, 522, 523, 524, 525, 526, 527, 530]) {
      const page = `<html><head><title>${statut} | exemple.invalid</title></head><body>Le relais n’a pas reçu de réponse.</body></html>`
      expect(await extraireErreurFonction(http(statut, page), 'repli'), String(statut)).toBe(MOTS_DES_REFUS_DES_FONCTIONS.delai)
    }
    expect(await extraireErreurFonction(http(503, '{"error":"  "}'), 'repli')).toBe(MOTS_DES_REFUS_DES_FONCTIONS.delai)
    expect(MOTS_DES_REFUS_DES_FONCTIONS.delai).toMatch(/a pu aboutir/)
  })

  // LE 503 DE LA PLATEFORME : la fonction n'a pas démarré (`BOOT_ERROR`, https://supabase.com/docs/guides/functions/status-codes),
  // rien n'a pu s'écrire — il se réessaie sans risque, par le code que le corps ou l'en-tête `sb-error-code` portent.
  it('un 503 « BOOT_ERROR » de la plateforme reste « indisponible » : rien n’a pu s’écrire', async () => {
    expect(await extraireErreurFonction(http(503, '{"code":"BOOT_ERROR","message":"Function failed to start (please check logs)"}'), 'repli'))
      .toBe(MOTS_DES_REFUS_DES_FONCTIONS.indisponible)
    const enTete = new FunctionsHttpError(new Response('', { status: 503, headers: { 'sb-error-code': 'BOOT_ERROR' } }))
    expect(await extraireErreurFonction(enTete, 'repli')).toBe(MOTS_DES_REFUS_DES_FONCTIONS.indisponible)
    // Le code ne vaut que sous un 503 : un 502 qui le porterait reste une réponse perdue.
    expect(await extraireErreurFonction(http(502, '{"code":"BOOT_ERROR"}'), 'repli')).toBe(MOTS_DES_REFUS_DES_FONCTIONS.delai)
  })

  it('une phrase écrite par la fonction l’emporte sur la cause, sauf sous un 401', async () => {
    expect(await extraireErreurFonction(http(504, JSON.stringify({ error: 'La question a pris plus de deux minutes.' })), 'repli'))
      .toBe('La question a pris plus de deux minutes.')
    expect(await extraireErreurFonction(http(503, JSON.stringify({ error: 'Le plafond n’a pas pu être vérifié.' })), 'repli'))
      .toBe('Le plafond n’a pas pu être vérifié.')
  })

  it('une connexion perdue, sans réponse, se dit comme telle', async () => {
    expect(await extraireErreurFonction(new FunctionsFetchError(new TypeError('Failed to fetch')), 'repli'))
      .toBe(MOTS_DES_REFUS_DES_FONCTIONS.reseau)
  })

  it('une coupure levée hors de supabase-js, ou un morceau non chargé : jamais le repli qui affirmerait « n’a pas été »', async () => {
    expect(await extraireErreurFonction(new TypeError('Load failed'), 'Le paiement n’a pas été enregistré.')).toBe(MOTS_DES_REFUS_DES_FONCTIONS.reseau)
    expect(await extraireErreurFonction({ message: 'TypeError: Failed to fetch' }, 'repli')).toBe(MOTS_DES_REFUS_DES_FONCTIONS.reseau)
    expect(await extraireErreurFonction(new TypeError('Failed to fetch dynamically imported module: x.js'), 'repli')).toBe(MORCEAU_NON_CHARGE)
    expect(MOTS_DES_REFUS_DES_FONCTIONS.reseau).toMatch(/peut-être abouti/)
  })

  it('jamais l’anglais du client Supabase, sur aucune des formes', async () => {
    for (const e of [
      http(401, ''), http(429, ''), http(500, ''), http(504, ''), http(546, ''),
      new FunctionsRelayError(new Response('', { status: 502 })), new FunctionsFetchError(new TypeError('Failed to fetch')),
    ]) {
      expect(await extraireErreurFonction(e), e.name).not.toMatch(ANGLAIS)
    }
  })

  // LE TROISIÈME PARAMÈTRE A UN DÉFAUT : les mots communs ; l'assistant passe les siens (lib/assistantDuNavigateur.ts).
  it('les mots par défaut sont les mots communs, et un appelant peut passer les siens', async () => {
    const mots = { session: 's', reseau: 'r', delai: 'd', frequence: 'f', indisponible: 'i' }
    expect(await extraireErreurFonction(http(504, ''), 'repli', mots)).toBe('d')
    expect(await extraireErreurFonction(new FunctionsFetchError(new TypeError('x')), 'repli', mots)).toBe('r')
    expect(await extraireErreurFonction(http(504, ''))).toBe(MOTS_DES_REFUS_DES_FONCTIONS.delai)
  })

  // LES MOTS VALENT DANS LES DEUX ESPACES : le cabinet se vouvoie, le client se tutoie, et des écrans du client passent ici.
  it('les mots communs sont impersonnels : ni « vous » ni « tu »', () => {
    for (const phrase of Object.values(MOTS_DES_REFUS_DES_FONCTIONS)) {
      expect(phrase).not.toMatch(/\b(vous|votre|vos|tu|ton|ta|tes|te|toi)\b/i)
      expect(phrase).not.toMatch(/ez\b/)
    }
  })
})
