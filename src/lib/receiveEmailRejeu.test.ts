import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { executerModule } from '../test/compilationSeparee'

// LE PARTAGE ENTRE ÉCHEC PASSAGER ET ÉCHEC DÉFINITIF DE receive-email (relecture adverse du 19/12/2026). La demande faite à Resend
// partait sous un délai de 4 s, et tout échec se consignait en dépôt échoué, la réception rendant 200 : Resend ne rejouait plus.
// Désormais un échec passager laisse la réservation à reprendre et rend 503 ; un échec définitif se consigne ; à la dernière
// tentative de Resend, un échec passager se consigne aussi. Le harnais HTTP joue ces issues de bout en bout
// (contratsFonctions.ts, edgeFunctionsHttp.test.ts) ; ce fichier tient les cinq jugements eux-mêmes, extraits de la vraie source
// et exécutés seuls, et l'épinglage du SDK de Resend, dont la forme des erreurs décide du partage.

const CHEMIN = new URL('../../supabase/functions/receive-email/index.ts', import.meta.url)
const SOURCE = readFileSync(CHEMIN, 'utf8')

interface Jugements {
  statutPassager: (statut: number) => boolean
  statutPassagerDeResend: (statut: number) => boolean
  echecPassagerDeResend: (erreur: unknown) => boolean
  echecPassagerDuStockage: (erreur: unknown) => boolean
  refusPassagerDeLaBase: (erreur: unknown) => boolean
  derniereTentative: (creeLe: unknown, maintenantMs: number) => boolean
}

/** Le bloc des jugements, de `statutPassager` à la fin de `derniereTentative`, exécuté seul : il n'emprunte rien au fichier. */
function jugements(source: string = SOURCE): Jugements {
  const debut = source.indexOf('export function statutPassager(')
  expect(debut, '`statutPassager` introuvable dans receive-email').toBeGreaterThan(-1)
  const tete = source.indexOf('export function derniereTentative(', debut)
  expect(tete, '`derniereTentative` introuvable après `statutPassager`').toBeGreaterThan(debut)
  const fin = source.indexOf('\n}\n', tete)
  expect(fin).toBeGreaterThan(tete)
  return executerModule<Jugements>(source.slice(debut, fin + 2))
}

const HEURE = 3_600_000
const MINUTE = 60_000

describe('receive-email — le SDK de Resend épinglé', () => {
  /** Toutes les formes sous lesquelles la source nomme le paquet `resend` (import statique ou dynamique, spécificateur nu). */
  // Commentaires compris : un nom de version écrit en commentaire qui ne serait plus celui de l'import mentirait aussi.
  const nomsDeResend = (source: string) => [...new Set([...source.matchAll(/["'`]((?:npm:|jsr:|https?:\/\/[^"'`]*?)?resend(?:@[^"'`/]*)?(?:\/[^"'`]*)?)["'`]/g)].map((m) => m[1]))]

  it('la source ne nomme `resend` que sous `npm:resend@6.50.0`, et l’importe une fois', () => {
    expect(nomsDeResend(SOURCE)).toEqual(['npm:resend@6.50.0'])
    expect(SOURCE.match(/^import \{ Resend \} from "npm:resend@6\.50\.0"$/gm)).toHaveLength(1)
  })

  it.each([
    ['la majeure seule', 'npm:resend@6'],
    ['un intervalle', 'npm:resend@^6.50.0'],
    ['sans version', 'npm:resend'],
    ['une autre version exacte', 'npm:resend@6.51.0'],
  ])('un défaut planté : %s — refusé', (_quoi, forme) => {
    const plante = SOURCE.replace('from "npm:resend@6.50.0"', `from "${forme}"`)
    expect(plante).not.toBe(SOURCE)
    expect(nomsDeResend(plante)).not.toEqual(['npm:resend@6.50.0'])
  })

  it('un défaut planté : un second import dynamique non épinglé — refusé', () => {
    const plante = SOURCE.replace('import { createClient }', 'const _r = await import("npm:resend@6")\nimport { createClient }')
    expect(plante).not.toBe(SOURCE)
    expect(nomsDeResend(plante)).not.toEqual(['npm:resend@6.50.0'])
  })

  it('le harnais et les prothèses de type déclarent la version épinglée', () => {
    expect(readFileSync(new URL('../test/fonctionsEdge.ts', import.meta.url), 'utf8')).toContain("'npm:resend@6.50.0':")
    expect(readFileSync(new URL('../../supabase/types/npm.d.ts', import.meta.url), 'utf8')).toContain("declare module 'npm:resend@6.50.0'")
  })
})

describe('receive-email — les jugements de l’échec passager', () => {
  const j = jugements()

  it('un statut passager : 408, 425, 429 et les 5xx ; le reste définitif', () => {
    for (const s of [408, 425, 429, 500, 502, 503, 504, 599]) expect(j.statutPassager(s), String(s)).toBe(true)
    for (const s of [200, 400, 401, 403, 404, 409, 410, 413, 422, 600]) expect(j.statutPassager(s), String(s)).toBe(false)
  })

  it('Resend : le statut d’abord, puis le genre ; un genre inconnu ou une erreur sans forme sont définitifs', () => {
    // Les formes que rend le SDK 6.50 (lues dans son code publié) : le corps JSON de l'API, `statusCode` compris ; un corps illisible,
    // `application_error` au statut de la réponse ; un `fetch` qui lève ou s'abandonne, `application_error` au statut nul.
    expect(j.echecPassagerDeResend({ statusCode: 503, name: 'service_unavailable' })).toBe(true)
    expect(j.echecPassagerDeResend({ statusCode: 429, name: 'rate_limit_exceeded' })).toBe(true)
    expect(j.echecPassagerDeResend({ statusCode: 502, name: 'application_error' })).toBe(true)
    expect(j.echecPassagerDeResend({ statusCode: null, name: 'application_error', message: 'Unable to fetch data.' })).toBe(true)
    expect(j.echecPassagerDeResend({ name: 'dns_lookup_failed' })).toBe(true)
    expect(j.echecPassagerDeResend({ statusCode: 404, name: 'not_found' })).toBe(false)
    expect(j.echecPassagerDeResend({ statusCode: 404, name: 'application_error' })).toBe(false)
    // La clé refusée se répare (seconde relecture adverse du 19/12/2026) : passagère, sous son statut comme sous son seul genre.
    expect(j.echecPassagerDeResend({ statusCode: 401, name: 'missing_api_key' })).toBe(true)
    expect(j.echecPassagerDeResend({ statusCode: 403, name: 'restricted_api_key' })).toBe(true)
    expect(j.echecPassagerDeResend({ name: 'invalid_api_key' })).toBe(true)
    expect(j.echecPassagerDeResend({ statusCode: 422, name: 'validation_error' })).toBe(false)
    expect(j.echecPassagerDeResend({ name: 'not_found' })).toBe(false)
    expect(j.echecPassagerDeResend({})).toBe(false)
    expect(j.echecPassagerDeResend(null)).toBe(false)
    expect(j.echecPassagerDeResend('délai')).toBe(false)
  })

  it('Resend et son lien de téléchargement : 401 et 403 se réparent ; 404 et 410 sont définitifs', () => {
    for (const s of [401, 403, 408, 429, 500, 503]) expect(j.statutPassagerDeResend(s), String(s)).toBe(true)
    for (const s of [400, 404, 410, 413, 422]) expect(j.statutPassagerDeResend(s), String(s)).toBe(false)
    // Le statut d'un autre que Resend ne change pas : 401 et 403 y restent définitifs.
    expect(j.statutPassager(401)).toBe(false)
    expect(j.statutPassager(403)).toBe(false)
  })

  it('le stockage : sans statut ou un statut passager ; un refus 4xx définitif', () => {
    expect(j.echecPassagerDuStockage({ name: 'StorageUnknownError' })).toBe(true)
    expect(j.echecPassagerDuStockage({ status: 503 })).toBe(true)
    expect(j.echecPassagerDuStockage(null)).toBe(true)
    expect(j.echecPassagerDuStockage({ status: 400, name: 'StorageApiError' })).toBe(false)
    expect(j.echecPassagerDuStockage({ status: 413 })).toBe(false)
  })

  it('la base : les classes 08, 40, 53, 57 et PGRST000 à 003, ou un statut passager ; un refus de règle définitif', () => {
    for (const code of ['08006', '40001', '40P01', '53300', '57014', 'PGRST000', 'PGRST003']) expect(j.refusPassagerDeLaBase({ code }), code).toBe(true)
    expect(j.refusPassagerDeLaBase({ code: '', status: 503 })).toBe(true)
    for (const code of ['23505', '23514', '42501', 'P0001', '22P02', 'PGRST004', 'PGRST116']) expect(j.refusPassagerDeLaBase({ code, status: 400 }), code).toBe(false)
    expect(j.refusPassagerDeLaBase(null)).toBe(false)
  })

  it('la dernière tentative : au-delà de 22 h, entre la septième tentative de Resend et la huitième', () => {
    const maintenant = Date.parse('2026-12-19T12:00:00Z')
    const ilYA = (ms: number) => new Date(maintenant - ms).toISOString()
    // Le calendrier public (resend.com/docs/webhooks/retries-and-replays, lu le 19/12/2026) : 0, 5 s, 5 min, 30 min, 2 h, 5 h,
    // 10 h, 10 h, chacune après l'échec de la précédente — une tentative tenant au plus 150 s, le mur de la plateforme.
    const ecarts = [0, 5_000, 5 * MINUTE, 30 * MINUTE, 2 * HEURE, 5 * HEURE, 10 * HEURE, 10 * HEURE]
    const auPlusTot = ecarts.map((_, i) => ecarts.slice(0, i + 1).reduce((a, b) => a + b, 0))
    const auPlusTard = auPlusTot.map((t, i) => t + i * 150_000)
    // Les sept premières ne sont jamais la dernière ; la huitième l'est toujours.
    for (let i = 0; i < 7; i++) expect(j.derniereTentative(ilYA(auPlusTard[i]), maintenant), `tentative ${i + 1}`).toBe(false)
    expect(j.derniereTentative(ilYA(auPlusTot[7]), maintenant), 'tentative 8').toBe(true)
    expect(j.derniereTentative(ilYA(22 * HEURE - 1), maintenant)).toBe(false)
    expect(j.derniereTentative(ilYA(22 * HEURE), maintenant)).toBe(true)
  })

  it('la dernière tentative : un instant absent ou illisible tient la tentative pour la dernière — la trace d’hier', () => {
    const maintenant = Date.parse('2026-12-19T12:00:00Z')
    for (const v of [undefined, null, '', 42, 'hier', '2026-13-45T99:99:00Z', '19/12/2026 10:00']) {
      expect(j.derniereTentative(v, maintenant), String(v)).toBe(true)
    }
    // Un instant à venir de quelques minutes (une horloge en avance) n'est pas la dernière ; au-delà d'une heure, il se tient pour
    // illisible — sinon il ne vieillirait jamais assez, et la huitième tentative rendrait encore 503.
    expect(j.derniereTentative('2026-12-19T12:05:00Z', maintenant)).toBe(false)
    expect(j.derniereTentative('2026-12-19T13:00:00Z', maintenant)).toBe(false)
    expect(j.derniereTentative('2026-12-19T13:00:01Z', maintenant)).toBe(true)
    expect(j.derniereTentative('2027-12-19T12:00:00Z', maintenant)).toBe(true)
    // Un rejeu demandé au tableau de bord de Resend, des jours plus tard : la dernière.
    expect(j.derniereTentative('2026-12-10T12:00:00Z', maintenant)).toBe(true)
  })

  it('un défaut planté : le seuil avancé sous la septième tentative — attrapé', () => {
    const plante = SOURCE.replace('const DERNIERE_TENTATIVE_APRES_MS = 79_200_000', 'const DERNIERE_TENTATIVE_APRES_MS = 36_000_000')
    expect(plante).not.toBe(SOURCE)
    const maintenant = Date.parse('2026-12-19T12:00:00Z')
    expect(jugements(plante).derniereTentative(new Date(maintenant - 17 * HEURE - 50 * MINUTE).toISOString(), maintenant)).toBe(true)
  })

  it('un défaut planté : le 404 de Resend tenu pour passager — attrapé', () => {
    const plante = SOURCE.replace('return statut === 408 ||', 'return statut === 404 || statut === 408 ||')
    expect(plante).not.toBe(SOURCE)
    expect(jugements(plante).echecPassagerDeResend({ statusCode: 404, name: 'not_found' })).toBe(true)
  })
})
