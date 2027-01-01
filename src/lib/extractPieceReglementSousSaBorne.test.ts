import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { executerModule } from '../test/compilationSeparee'

// LE RÈGLEMENT ET LE RENDU DES PAGES DE LA RÉCEPTION SOUS LEUR BORNE (relecture adverse du 01/01/2027, edge-extract-piece-1#3 et
// edge-extract-piece-1701#1). Les deux compteurs de la lecture passaient sous `sousSaBorne` ; `regler_des_pages`, attendu après
// Textract et avant la citation, partait sans délai : une base qui ne répondait pas menait la requête jusqu'au mur de la
// plateforme (150 s), sans réponse, et receive-email la rejouait — Textract payé deux fois. `rendre_des_pages` (derrière sa
// constante baissée) avait le même manque. Ici les deux fonctions extraites de la source servie, devant un client du service qui
// ne répond jamais, la borne ramenée à 20 ms : elles rendent, le pire reste compté, et le journal le dit.
const SOURCE = readFileSync(new URL('../../supabase/functions/extract-piece/index.ts', import.meta.url), 'utf8')

function entre(source: string, debut: string, fin: string): string {
  const d = source.indexOf(debut)
  const f = source.indexOf(fin, d)
  expect(d, `« ${debut} » introuvable dans extract-piece`).toBeGreaterThan(-1)
  expect(f, `« ${fin} » introuvable dans extract-piece`).toBeGreaterThan(d)
  return source.slice(d, f)
}

type Admin = { rpc: (nom: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }> }
type Reservees = { dossier: string; jour: string; pire: number }
type Bloc = {
  reglerLesPagesDeLaReception: (admin: Admin, reservees: Reservees, blocs: readonly { BlockType?: string }[]) => Promise<void>
  rendreLesPagesDUnRefusDEmblee: (admin: () => Admin, reservees: Reservees, err: unknown) => Promise<void>
  marquerLeRefusDEmblee: (err: unknown) => void
}

/** Le bloc des pages de la réception, du règlement à sa fin, avec l'appel sous sa borne et la citation d'une erreur ; la borne
 *  d'un compteur ramenée à 20 ms, la constante du rendu levée (son état de demain). */
function extraire(source: string): Bloc {
  const code = [
    entre(source, '// ── DÉBUT COPIE citationDeLErreur', '// ── FIN COPIE citationDeLErreur'),
    'const PAGES_AU_PIRE_D_UN_PDF = 3_000',
    'type PagesReservees = { dossier: string; jour: string; pire: number }',
    entre(source, '/** Règle la réservation aux pages que Textract a rendues', '// ── FIN DES PAGES LUES À LA RÉCEPTION ──')
      .replace('const PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE = false', 'const PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE = true'),
    entre(source, '// ── DÉBUT APPEL SOUS SA BORNE ──', '// ── FIN APPEL SOUS SA BORNE ──'),
    'const BORNE_D_UN_COMPTEUR_MS = 20',
    'export { reglerLesPagesDeLaReception, rendreLesPagesDUnRefusDEmblee, marquerLeRefusDEmblee }',
  ].join('\n')
  return executerModule<Bloc>(code)
}

const SANS_REPONSE: Admin = { rpc: () => new Promise<never>(() => {}) }
const RESERVEES: Reservees = { dossier: '00000000-0000-4000-8000-000000000001', jour: '2026-12-01', pire: 3_000 }
const DEUX_PAGES = [{ BlockType: 'PAGE' }, { BlockType: 'PAGE' }]

/** Rend « rendu » si la promesse rend avant une seconde, sinon « sans réponse ». */
const avantUneSeconde = (p: Promise<void>) =>
  Promise.race([p.then(() => 'rendu'), new Promise<string>((r) => setTimeout(() => r('sans réponse'), 1_000))])

afterEach(() => { vi.restoreAllMocks() })

const SOUS_SA_BORNE = 'const { data, error } = await sousSaBorne(() => admin.rpc("regler_des_pages", {'
const RENDU_SOUS_SA_BORNE = 'const { data, error } = await sousSaBorne(() => admin().rpc("rendre_des_pages", {'

describe('extract-piece : le règlement et le rendu des pages de la réception sous leur borne', () => {
  it('un règlement sans réponse rend à sa borne ; le pire reste compté, et le journal le dit', async () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { reglerLesPagesDeLaReception } = extraire(SOURCE)
    expect(await avantUneSeconde(reglerLesPagesDeLaReception(SANS_REPONSE, RESERVEES, DEUX_PAGES))).toBe('rendu')
    expect(erreurs).toHaveBeenCalledWith('[extract-piece] règlement des pages de la réception injoignable : le pire reste compté')
  })

  it('un rendu sans réponse rend à sa borne ; le pire reste compté, et le journal le dit', async () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { rendreLesPagesDUnRefusDEmblee, marquerLeRefusDEmblee } = extraire(SOURCE)
    const refus = Object.assign(new Error('refus'), { name: 'BadDocumentException' })
    marquerLeRefusDEmblee(refus)
    expect(await avantUneSeconde(rendreLesPagesDUnRefusDEmblee(() => SANS_REPONSE, RESERVEES, refus))).toBe('rendu')
    expect(erreurs).toHaveBeenCalledWith('[extract-piece] rendu des pages de la réception injoignable : le pire reste compté')
  })

  it('un règlement qui répond passe comme hier', async () => {
    const appels: string[] = []
    const admin: Admin = { rpc: async (nom, args) => { appels.push(`${nom} ${String(args.p_lues)}`); return { data: true, error: null } } }
    const { reglerLesPagesDeLaReception } = extraire(SOURCE)
    await reglerLesPagesDeLaReception(admin, RESERVEES, DEUX_PAGES)
    expect(appels).toEqual(['regler_des_pages 2'])
  })

  it('le défaut replanté se voit : sans sa borne, le règlement attend sans fin', async () => {
    expect(SOURCE).toContain(SOUS_SA_BORNE)
    expect(SOURCE).toContain(RENDU_SOUS_SA_BORNE)
    // L'appel rendu tel quel, sans course contre sa borne : le défaut d'hier.
    const sansBorne = SOURCE.replace(SOUS_SA_BORNE, 'const { data, error } = await sansSaBorne(() => admin.rpc("regler_des_pages", {')
      .replace('// ── FIN APPEL SOUS SA BORNE ──', 'const sansSaBorne = <T,>(appel: () => PromiseLike<T>, _ms: number) => appel()\n// ── FIN APPEL SOUS SA BORNE ──')
    expect(sansBorne).not.toBe(SOURCE)
    const { reglerLesPagesDeLaReception } = extraire(sansBorne)
    expect(await avantUneSeconde(reglerLesPagesDeLaReception(SANS_REPONSE, RESERVEES, DEUX_PAGES))).toBe('sans réponse')
  })

  it('tout appel du client du service d’extract-piece part sous sa borne, hors du bloc DEUX FACTEURS copié', () => {
    const appels = SOURCE.match(/\.rpc\(/g) ?? []
    const bornes = SOURCE.match(/sousSaBorne\(\(\) => admin(?:\(\))?\.rpc\(/g) ?? []
    // L'exception, comptée : l'appel de `deux_facteurs_satisfaits`, sous le jeton de l'appelant, dans le bloc DEUX FACTEURS que
    // quatorze fonctions portent au caractère près — hors de ce lot.
    const exceptions = SOURCE.match(/appelant\.rpc\("deux_facteurs_satisfaits"\)/g) ?? []
    expect(exceptions.length).toBe(1)
    expect(bornes.length).toBe(4)
    expect(bornes.length + exceptions.length).toBe(appels.length)
  })
})
